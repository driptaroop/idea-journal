package api

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"sync"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

//go:embed schemas.gen.json
var schemas []byte

var validators = sync.OnceValues(func() (map[string]*jsonschema.Schema, error) {
	doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(schemas))
	if err != nil {
		return nil, err
	}
	c := jsonschema.NewCompiler()
	c.AssertFormat()
	const root = "urn:idea-journal:contract"
	if err = c.AddResource(root, doc); err != nil {
		return nil, err
	}
	out := map[string]*jsonschema.Schema{}
	for _, name := range []string{"Idea", "Alternative", "SavedView", "SectionTemplate", "Tag", "Activity", "Decision", "BulkEdit", "BulkTrash", "BulkRestore", "ExportOptions", "ImportOptions", "Credentials", "IssueToken", "SeenThrough", "NewIdea", "EditIdea", "ChangeStatus", "MoveIdea", "NewTag", "EditTag", "MergeTags",
		"NewAlternative", "EditAlternative", "LinkAlternative", "EditCompetition",
		"NewTemplate", "EditTemplate", "ApplyTemplate", "NewSection", "EditSection",
		"NewFinding", "EditFinding", "NewObservation", "EditObservation",
		"NewLink", "EditAttachment", "NewView", "EditView", "NewRelationship",
	} {
		if out[name], err = c.Compile(root + "#/components/schemas/" + name); err != nil {
			return nil, fmt.Errorf("compile %s: %w", name, err)
		}
	}
	return out, nil
})

func Prepare() error { _, err := validators(); return err }

// Validate the original JSON before decoding. In particular a zero value cannot
// distinguish a missing required field from an explicitly supplied false.
func Decode(name string, body io.Reader, target any) ([]byte, error) {
	data, err := io.ReadAll(body)
	if err != nil {
		return nil, err
	}
	v, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	all, err := validators()
	if err != nil {
		return nil, err
	}
	if all[name] == nil {
		return nil, fmt.Errorf("unknown request schema %q", name)
	}
	if err = all[name].Validate(v); err != nil {
		return nil, err
	}
	return data, json.Unmarshal(data, target)
}

// AgentGrants returns the operation allowlist embedded at contract generation.
func AgentGrants() (map[string][]Permission, error) {
	var data struct{ Grants map[string][]Permission }
	if err := json.Unmarshal(schemas, &data); err != nil {
		return nil, err
	}
	if len(data.Grants) == 0 {
		return nil, fmt.Errorf("missing agent grants: regenerate the API bindings")
	}
	return data.Grants, nil
}
