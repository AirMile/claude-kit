---
type: regex
target: { source: file, path: outreach-drafts.md }
pattern: "^(?=[\\s\\S]*Hi Karin,\\n\\nRecent kwam ik Loodgieter Alfa tegen en las ik dat jullie sinds 1978 in Schiedam werken\\.)(?=[\\s\\S]*Daarnaast toont de pagina Diensten geen foto van opgeleverd werk\\.)(?=[\\s\\S]*- Seen 2026-11-28: geen aanvraagformulier op Contact \\(https://alfa\\.example/contact, 375 px\\))(?![\\s\\S]*###[^\\n]*Alfa[\\s\\S]*###[^\\n]*Alfa)(?![\\s\\S]*(niet versturen|do not send|vervangen door|herzien))"
flags: i
---
