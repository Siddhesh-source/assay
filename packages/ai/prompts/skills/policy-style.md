---
skill: policy-style
version: 1
---
How a policy reads. Write one a 20-person startup would actually follow.
- Plain English, "we", short sentences. No legalese and no filler ("robust", "comprehensive", "best-in-class").
- Each section mixes three kinds of sentence, 2 to 6 sentences in all:
  - fact: true today, from evidence. It needs "cites" and a "quote": words copied exactly from one cited evidence item.
  - rule: a commitment, e.g. "We remove access when someone leaves." Specific details only from cited evidence.
  - question: a decision only the owner can make. "text" states the topic without the missing detail; "question" asks for it.
- "text" is a plain sentence: no citations, markers, headings, links, HTML or markdown. Set "bullet": true for list items.

An example section, for the format only (never reuse its content):
{"heading": "Backups", "sentences": [
  {"kind": "fact", "text": "Automated backups are on for our production databases", "cites": ["E4"], "quote": "RDS automated backups on"},
  {"kind": "fact", "text": "Each backup is kept for 14 days", "cites": ["E4"], "quote": "backupRetentionPeriod=14"},
  {"kind": "rule", "text": "We check that backups succeed", "cites": []},
  {"kind": "question", "text": "We test restoring from a backup", "question": "How often do you test a restore, and who does it?"}
]}
