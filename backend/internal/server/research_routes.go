package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func (s *server) ListSections(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.ListSectionsParams) {

	sections.list(s, w, r, idea, p.Page, p.Size, nil)
}

func (s *server) GetSection(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID) {
	sections.get(s, w, r, idea, id)
}

func (s *server) CreateSection(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.CreateSectionParams) {
	sections.create(s, w, r, idea, p.IdempotencyKey, "NewSection", func(tx *sql.Tx, v *api.Section, _ []byte) error {
		if v.TemplateId == nil {
			return nil
		}
		return apply(tx, v, *v.TemplateId, nil)
	})
}

func (s *server) UpdateSection(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.UpdateSectionParams) {
	sections.edit(s, w, r, idea, id, p.IfMatch, "EditSection")
}

func (s *server) DeleteSection(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.DeleteSectionParams) {
	sections.remove(s, w, r, idea, id, p.IfMatch, string(p.Confirm))
}

func (s *server) ListFindings(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.ListFindingsParams) {
	if p.Assessment != nil && !p.Assessment.Valid() {
		fail(w, 422, "Unknown assessment.")
		return
	}
	findings.list(s, w, r, idea, p.Page, p.Size, func(v api.Finding) bool {
		return (p.SectionId == nil || v.SectionId != nil && *v.SectionId == *p.SectionId) && (p.Pinned == nil || *p.Pinned == v.Pinned) && (p.Assessment == nil || v.Assessment != nil && *v.Assessment == *p.Assessment)
	})
}

func (s *server) GetFinding(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID) {
	findings.get(s, w, r, idea, id)
}

func (s *server) CreateFinding(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.CreateFindingParams) {
	findings.create(s, w, r, idea, p.IdempotencyKey, "NewFinding", func(_ *sql.Tx, v *api.Finding, _ []byte) error {
		v.CreatedAt = s.now()
		v.UpdatedAt = v.CreatedAt
		v.Actor = actor(r)
		return nil
	})
}

func (s *server) UpdateFinding(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.UpdateFindingParams) {
	findings.edit(s, w, r, idea, id, p.IfMatch, "EditFinding")
}

func (s *server) DeleteFinding(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.DeleteFindingParams) {
	findings.remove(s, w, r, idea, id, p.IfMatch, string(p.Confirm))
}

func (s *server) ListObservations(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.ListObservationsParams) {

	observations.list(s, w, r, idea, p.Page, p.Size, func(v api.Observation) bool {
		return (p.Keyword == nil || strings.EqualFold(v.Keyword, *p.Keyword)) && (p.Geography == nil || strings.EqualFold(v.Geography, *p.Geography))
	})
}

func (s *server) GetObservation(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID) {
	observations.get(s, w, r, idea, id)
}

func (s *server) CreateObservation(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.CreateObservationParams) {
	observations.create(s, w, r, idea, p.IdempotencyKey, "NewObservation", nil)
}

func (s *server) UpdateObservation(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.UpdateObservationParams) {
	observations.edit(s, w, r, idea, id, p.IfMatch, "EditObservation")
}

func (s *server) DeleteObservation(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.DeleteObservationParams) {
	observations.remove(s, w, r, idea, id, p.IfMatch, string(p.Confirm))
}

func (s *server) ListCompetition(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.ListCompetitionParams) {

	competition.list(s, w, r, idea, p.Page, p.Size, nil)
}

func (s *server) GetCompetitionEntry(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID) {
	competition.get(s, w, r, idea, id)
}

func (s *server) CreateCompetitionEntry(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.CreateCompetitionEntryParams) {
	competition.create(s, w, r, idea, p.IdempotencyKey, "LinkAlternative", func(tx *sql.Tx, v *api.CompetitionEntry, raw []byte) error {
		var link api.LinkAlternative
		if err := json.Unmarshal(raw, &link); err != nil {
			return err
		}
		return loadShared(tx, "alternative", link.AlternativeId, &v.Alternative)
	})
}

func (s *server) UpdateCompetitionEntry(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.UpdateCompetitionEntryParams) {
	competition.edit(s, w, r, idea, id, p.IfMatch, "EditCompetition")
}

func (s *server) DeleteCompetitionEntry(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.DeleteCompetitionEntryParams) {
	competition.remove(s, w, r, idea, id, p.IfMatch, string(p.Confirm))
}

func (s *server) ListAttachments(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.ListAttachmentsParams) {

	attachments.list(s, w, r, idea, p.Page, p.Size, func(v api.Attachment) bool {
		return p.FindingId == nil || v.FindingId != nil && *v.FindingId == *p.FindingId
	})
}

func (s *server) GetAttachment(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID) {
	attachments.get(s, w, r, idea, id)
}

func (s *server) AddLink(w http.ResponseWriter, r *http.Request, idea uuid.UUID, p api.AddLinkParams) {
	attachments.create(s, w, r, idea, p.IdempotencyKey, "NewLink", func(_ *sql.Tx, v *api.Attachment, _ []byte) error { v.UploadedAt = s.now(); return nil })
}

func (s *server) EditAttachment(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.EditAttachmentParams) {
	attachments.edit(s, w, r, idea, id, p.IfMatch, "EditAttachment")
}

func (s *server) RemoveAttachment(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.RemoveAttachmentParams) {
	attachments.remove(s, w, r, idea, id, p.IfMatch, string(p.Confirm))
}
