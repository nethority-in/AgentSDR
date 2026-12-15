# AgentSDR: how it works and what it does (for the Sales demo)

AgentSDR is one place where a sales team finds leads, contacts them on **email, LinkedIn, WhatsApp and phone**, and handles every reply. The AI reads replies, drafts answers, books meetings and chases leads until they move forward or say stop.

## The one-minute story

1. **Get leads**: import a CSV/Excel sheet, or find them in the lead database.
2. **Reach out**: campaigns send email, LinkedIn invitations and messages, WhatsApp messages. An AI agent can also phone leads on WhatsApp.
3. **Replies come back to one place**: the AI classifies each reply (interested, not now, out of office, referral, do not contact).
4. **CRM**: each person is a record in a pipeline stage. The AI drafts the reply; a rep reviews and sends (or it auto-sends if switched on).
5. **Meetings**: bookings through Cal.com or Google Calendar move the lead to Meeting Booked. After the meeting the rep answers "What happened?" and the lead moves on.

## Features by area

### 1. Leads
- Import CSV/XLSX. Extra columns (e.g. Job Title) become merge fields usable as `{{jobTitle}}`.
- Duplicate and suppression checks on import.
- Lead database: people and companies, custom fields, lead categories.
- Tables with AI/enrichment columns (enrichment providers per table).
- Public API (`/api/v1`) and an MCP server, so other apps or Claude can add leads, read the CRM and draft replies.

### 2. Email campaigns
- Multi-step sequences with timed follow-ups, merge fields, unsubscribe link.
- Send from Google Workspace mailboxes, Gmail/Outlook/IMAP accounts linked through Unipile, or one Mailjet sender. Several mailboxes work together.
- Sending rules per organization: emails a day, gaps between sends, sending hours and time zone, per-mailbox daily limit.
- Campaign priority (Urgent / High / Medium / Low): the highest-priority campaign is worked first.
- Safe sending: a step never goes out twice; uncertain sends are checked in Sent before any retry.
- Replies stop the sequence automatically.

### 3. LinkedIn
- Connect LinkedIn accounts through Unipile.
- Campaigns: connection invitations, then follow-up messages once accepted.
- Daily invite limits and run sizes (safe defaults, adjustable per account).
- Inbound LinkedIn replies flow into the CRM.
- Lead search and lookups.

### 4. WhatsApp messaging
- Numbers are connected as "calling stations" (a WhatsApp Web session in a cloud browser). Older Unipile-linked numbers still work.
- Message campaigns: a first message plus timed follow-ups, sent from chosen numbers.
- Guardrails: warm-up for new numbers, new chats per day, gaps between sends, never to Do Not Contact.
- Replies land in the CRM and stop the sequence.
- Customer WhatsApp groups: after a demo, create the customer's group from the CRM record.

### 5. AI voice agent: phone calling on WhatsApp
- **AI calling campaigns**: the AI calls leads from cloud numbers, follows a reach sequence (call, redial, WhatsApp message, call next day) until a real conversation happens.
- Goal per campaign: book a meeting, hand over to the team, or either.
- The agent says it is an AI, follows the organization's calling instructions and the CRM knowledge documents, and records an outcome (booking link sent, hand-off, call back at an agreed time, stop, Do Not Contact).
- **Incoming calls**: a known lead who calls back is answered by the AI.
- **Rep dialer**: a rep works the campaign list; the system dials, the rep talks, then picks an outcome in a wrap-up form.
- **"Call now"** from a lead's record: a rep talks through a cloud number.
- Calls are recorded, transcribed and traced; a rep can rehearse the agent by typing.
- Calling hours, calls per day and warm-up are adjustable Sending rules.

### 6. CRM and Action required
- Pipelines with stages; the AI classifies each reply and moves the stage (can be set to human-only per pipeline).
- **Action required**: the one queue of what a person must do: replies to review, tasks due, meetings to answer, stuck leads, referrals.
- AI-drafted replies written as the sender, from the thread, knowledge documents and recent call notes.
- **Follow-ups**: each stage has a sequence that chases the lead until they move up or say stop; optional auto-send; "never idle" chaining into a long-term loop (one touch every 21 days).
- Referrals: when someone points us to a colleague, the CRM offers to start outreach to them.
- Out-of-office replies are recognised and the next message is rescheduled.
- Call requested: a reply asking to be phoned creates a "Call them" task and alerts the owner.
- Owners, tasks, custom deal fields, days-in-stage alerts.

### 7. Meetings
- Cal.com booking links in replies (`{{booking_link}}`); bookings update the CRM by themselves.
- The AI can book a time named in the thread, using real free slots.
- Google Calendar and Fathom per person: meetings sync, recorded calls attach to the lead, AI call notes suggest tasks and next steps.
- After a meeting a person answers "What happened?" (no-show, rescheduled, not interested, will install, and so on) and the lead moves accordingly.

### 8. AI, settings and team
- AI runs through the organization's own keys (OpenRouter, or Anthropic directly on our build). Prompts are editable in Langfuse, and every AI call is traced.
- Teams: organizations with owners, admins and members; every organization's data is separate.
- Settings: sending rules, instructions for CRM drafts and calling, knowledge documents, API keys, AI assistants (MCP) connection.

## What we need connected

| For | Needs |
| --- | --- |
| Everything AI | OpenRouter or Anthropic API key |
| LinkedIn, Unipile email | Unipile (paid plan after trial) |
| Email | Google Workspace, Unipile or Mailjet |
| WhatsApp numbers and calls | Calling worker, GoLogin or CloakBrowser |
| Call recordings | Cloudflare R2 |
| Meeting booking | Cal.com (and Google Calendar / Fathom per person) |

## Suggested demo (about 20 minutes)

1. **Import leads** (2 min): upload a sheet with 5 test leads.
2. **Email campaign** (4 min): create a campaign with a 3-step sequence, pick a mailbox, show sending rules, start.
3. **Reply handling** (4 min): reply from a test address; show it in Action required with the AI classification and drafted reply; send it from the CRM.
4. **LinkedIn and WhatsApp** (3 min): show a LinkedIn campaign and a WhatsApp sequence and their limits.
5. **AI calling** (4 min): show an AI campaign, its instructions, and a recorded call with transcript and outcome (or a rehearsal).
6. **Meetings** (3 min): a booking moves the lead to Meeting Booked; show "What happened?" after the meeting.

Tip: demo with test leads and addresses we control, never real prospects.
