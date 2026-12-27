package deckbox

import (
	"strings"
	"testing"
	"time"

	"github.com/PuerkitoBio/goquery"
)

func TestParseUpdated(t *testing.T) {
	tests := []struct {
		name string
		html string
		want time.Time
	}{
		{
			"updated today shows only a time",
			`<span id="time_1" data-epoch="1798348775" data-format="%H:%M">05:19</span>`,
			time.Date(2026, time.December, 27, 5, 19, 35, 0, time.UTC),
		},
		{
			"no epoch attribute",
			`<span id="time_1"> 15-Jan-2024 14:30 </span>`,
			time.Date(2024, time.January, 15, 14, 30, 0, 0, time.UTC),
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			doc, err := goquery.NewDocumentFromReader(strings.NewReader(tt.html))
			if err != nil {
				t.Fatal(err)
			}
			got, err := parseUpdated(doc.Find("span"))
			if err != nil {
				t.Fatal(err)
			}
			if !got.Equal(tt.want) {
				t.Fatalf("got %v, want %v", got, tt.want)
			}
		})
	}
}
