package academicwarning

import (
	"encoding/json"
	"strings"
)

// explainedEvidence is explainLevels on the stored JSON of one result and its run's snapshot.
func explainedEvidence(stored, snapshot []byte) (json.RawMessage, error) {
	var evidence []Evidence
	var config Config
	if err := json.Unmarshal(stored, &evidence); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(snapshot, &config); err != nil {
		return nil, err
	}
	explainLevels(evidence, config)
	return json.Marshal(evidence)
}

// explainLevels adds to a level between "Theo dõi" and "Nguy cơ" the bound the value crossed: the
// stored detail names only the regulation threshold. It is done on reading, so results stored
// earlier are explained too. config is the snapshot of the run that wrote the evidence.
func explainLevels(evidence []Evidence, config Config) {
	bounds := map[string]params{}
	for _, c := range config.Criteria {
		if p, err := parseParams(c.Type, c.Params); err == nil {
			bounds[c.Type] = p
		}
	}
	for i := range evidence {
		e := &evidence[i]
		p, known := bounds[e.Type]
		if !known || e.Level == nil || *e.Level < 1 || *e.Level >= MaxLevel || e.Value == nil || e.Threshold == nil {
			continue
		}
		var reason string
		switch e.Type {
		case TermFailedCreditRatio, OutstandingFailedCredits:
			// A criterion copied from another run may have been levelled with other bounds.
			if levelAbove(*e.Value, p.LevelCuts, *e.Threshold) != *e.Level {
				continue
			}
			bound := p.LevelCuts[*e.Level-1]
			if e.Type == TermFailedCreditRatio {
				reason = "đã trên " + num(bound*100) + "%"
			} else {
				reason = "đã trên " + num(bound) + " TC"
			}
		case TermGPA, CumulativeGPAByYear:
			if levelBelow(*e.Value, *e.Threshold, p.LevelMargins) != *e.Level {
				continue
			}
			reason = "còn dưới " + num(*e.Threshold+p.LevelMargins[*e.Level-1])
		default:
			continue
		}
		detail := strings.Replace(e.Detail, "ngưỡng trên", "vi phạm khi trên", 1)
		detail = strings.Replace(detail, "ngưỡng dưới", "vi phạm khi dưới", 1)
		e.Detail = detail + " Xếp " + LevelLabels[*e.Level] + " vì " + reason + "."
	}
}
