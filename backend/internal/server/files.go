package server

import (
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

const maxUpload = 32 << 20

func isImage(a api.Attachment) bool {
	switch value(a.MediaType, "") {
	case "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif":
		return true
	}
	return false
}

func (s *server) unlink(id uuid.UUID) {
	if err := os.Remove(filepath.Join(s.files, id.String())); err != nil && !os.IsNotExist(err) {
		log.Printf("remove attachment %s: %v", id, err)
	}
}

func (s *server) UploadAttachment(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.UploadAttachmentParams) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+(1<<20))
	if err := r.ParseMultipartForm(1 << 20); err != nil || r.MultipartForm == nil {
		fail(w, 422, "Send a multipart upload with one file up to 32 MiB.")
		return
	}
	form := r.MultipartForm
	defer form.RemoveAll()
	if len(form.File) != 1 || len(form.File["file"]) != 1 {
		fail(w, 422, "Choose one file.")
		return
	}
	part := form.File["file"][0]
	if part.Size > maxUpload {
		fail(w, 422, "Choose a file up to 32 MiB.")
		return
	}
	name := filepath.Base(strings.ReplaceAll(part.Filename, "\\", "/"))
	if name == "" || name == "." || name == ".." || strings.ContainsAny(name, "\r\n\x00") {
		fail(w, 422, "Invalid filename.")
		return
	}
	size := int(part.Size)
	a := api.Attachment{Filename: &name, Bytes: &size}
	for key, vals := range form.Value {
		if len(vals) != 1 {
			fail(w, 422, "Send each field once.")
			return
		}
		switch key {
		case "caption":
			a.Caption = &vals[0]
		case "findingId":
			id, err := uuid.Parse(vals[0])
			if err != nil {
				fail(w, 422, "Choose a valid finding.")
				return
			}
			a.FindingId = &id
		case "mockup":
			if vals[0] != "false" && vals[0] != "true" {
				fail(w, 422, "Use true or false for mockup.")
				return
			}
			a.Mockup = vals[0] == "true"
		default:
			fail(w, 422, "Unexpected upload field.")
			return
		}
	}
	src, err := part.Open()
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	defer src.Close()
	prefix := make([]byte, min(512, size))
	if _, err = io.ReadFull(src, prefix); err != nil {
		reply(w, 0, nil, err)
		return
	}
	typ := uploadType(prefix)
	a.MediaType = &typ
	if _, err = src.Seek(0, io.SeekStart); err != nil {
		reply(w, 0, nil, err)
		return
	}
	// Stage privately outside the web root. The supplied filename is metadata only.
	file, err := os.CreateTemp(s.files, ".incoming-*")
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	defer os.Remove(file.Name())
	hash := sha256.New()
	_, err = io.Copy(io.MultiWriter(file, hash), src)
	if err == nil {
		err = file.Sync()
	}
	if e := file.Close(); err == nil {
		err = e
	}
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	metadata, err := json.Marshal(a)
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	// Exclude the multipart boundary and server-generated fields from the retry key.
	a.Id = uuid.New()
	a.UploadedAt = s.now()
	err = s.create(w, r, p.IdempotencyKey, 201, hash.Sum(metadata), func(tx *sql.Tx) (any, error) {
		result, err := attachments.add(r, tx, idea, a, s.now())
		if err != nil {
			return nil, err
		}
		return result, os.Rename(file.Name(), filepath.Join(s.files, a.Id.String()))
	})
	if err != nil {
		s.unlink(a.Id)
	}
}

func (s *server) DownloadFile(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID) {
	var file api.Attachment
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		parent, err := loadIdea(tx, idea)
		if err != nil {
			return err
		}
		a, _ := attachments.find(&parent, id)
		if a == nil || a.Filename == nil {
			return sql.ErrNoRows
		}
		file = *a
		return nil
	})
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	src, err := os.Open(filepath.Join(s.files, id.String()))
	if err != nil {
		if os.IsNotExist(err) {
			err = sql.ErrNoRows
		}
		reply(w, 0, nil, err)
		return
	}
	defer src.Close()
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": *file.Filename}))
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	http.ServeContent(w, r, "", file.UploadedAt, src)
}

func uploadType(prefix []byte) string {
	typ := http.DetectContentType(prefix)
	if len(prefix) >= 12 && (string(prefix[4:12]) == "ftypavif" || string(prefix[4:12]) == "ftypavis") {
		typ = "image/avif"
	}
	return typ
}
