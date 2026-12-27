package search

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"collections/logger"

	"github.com/meilisearch/meilisearch-go"
)

// newTestIndex serves the create-index task with the given final state, and
// lets every other task succeed.
func newTestIndex(t *testing.T, createTask string) *Index {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.Method + " " + r.URL.Path {
		case "POST /indexes":
			w.WriteHeader(http.StatusAccepted)
			_, _ = fmt.Fprint(w, `{"taskUid":1,"status":"enqueued","type":"indexCreation"}`)
		case "PUT /indexes/magic_cards/settings/searchable-attributes":
			w.WriteHeader(http.StatusAccepted)
			_, _ = fmt.Fprint(w, `{"taskUid":2,"status":"enqueued","type":"settingsUpdate"}`)
		case "GET /tasks/1":
			_, _ = fmt.Fprint(w, createTask)
		case "GET /tasks/2":
			_, _ = fmt.Fprint(w, `{"uid":2,"status":"succeeded","type":"settingsUpdate"}`)
		default:
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(srv.Close)
	ctx := context.Background()
	return &Index{log: logger.NewLogger(ctx), client: meilisearch.New(srv.URL)}
}

func TestInitToleratesExistingIndex(t *testing.T) {
	x := newTestIndex(t, `{"uid":1,"status":"failed","type":"indexCreation",
		"error":{"message":"exists","code":"index_already_exists","type":"invalid_request"}}`)
	if err := x.init(context.Background()); err != nil {
		t.Fatalf("existing index should be reused: %v", err)
	}
}

func TestInitReportsFailedCreate(t *testing.T) {
	x := newTestIndex(t, `{"uid":1,"status":"failed","type":"indexCreation",
		"error":{"message":"disk full","code":"no_space_left_on_device","type":"system"}}`)
	err := x.init(context.Background())
	if err == nil || !strings.Contains(err.Error(), "no_space_left_on_device") {
		t.Fatalf("want the task's error code, got %v", err)
	}
}

func TestInitReportsUnreadableTask(t *testing.T) {
	x := newTestIndex(t, `not json`)
	if err := x.init(context.Background()); err == nil {
		t.Fatal("want an error when the task cannot be read")
	}
}
