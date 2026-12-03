# crumb

Made by **shreyasashokshetty**.

Minimal code sharing. Paste code, drop in images or files, pick an expiry, share a link.

## Run

```bash
npm install
npm start        # http://localhost:3000
```

Node 18+ required.

## Features

**Editor**
- Line-numbered editor, Tab indent, auto-indent on Enter, live line/char count
- Optional title, 21 languages, remembers your last language and expiry
- Draft autosave: refresh or close the tab without losing your code
- Load a code file by dropping it on an empty editor (language is detected from the extension)
- Share with the button or Ctrl/⌘ + Enter; the link is copied for you

**Files and images**
- Attach up to 10 files per snippet (10 MB each by default)
- Drag and drop anywhere, use the attach button, or paste a screenshot from the clipboard
- Upload progress, image thumbnails, remove before sharing
- Images show in a gallery with a full-size viewer; other files download
- File types are detected from the file contents, not the name. Only real images render inline; everything else, including SVG and HTML, is download-only and sandboxed

**Sharing controls**
- Expiry: 10 minutes, 1 hour, 1 day, 1 week, 30 days or never, with a live countdown
- Password protection (hashed with scrypt; attachments are protected too)
- Burn after reading: deleted about a minute after the first person other than you opens it
- Delete anytime from the snippet page or "my codes" (only the creator's browser holds the delete key)

**Viewing**
- Syntax highlighting, copy code, download as a file, raw view (`/raw/:id`)
- Click a line number to link to it (`#L12`), shift+click for a range (`#L12-L20`)
- Markdown snippets render as a sanitized preview with a source toggle
- Fork: open any snippet in the editor as a new copy
- View counter, link preview tags (hidden for protected and burn snippets)

**Everything else**
- "my codes" page with search, copy link, delete, and expired-snippet cleanup
- Light, dark or auto theme
- Security headers + CSP, per-IP rate limits, expired snippets and orphaned uploads swept every minute

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATA_DIR` | `./data` | Where `db.json`, uploads and the signing secret live |
| `MAX_FILE_MB` | `10` | Max size of each attachment |
| `TRUST_PROXY` | unset | Set to `1` behind a reverse proxy so rate limits use the real client IP |

## Deploy with Docker

```bash
docker build -t crumb .
docker run -p 3000:3000 -v crumb-data:/data crumb
```

## API

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/files` | Raw body, `x-filename` header (URL-encoded). Returns `{ id, name, size, type }` |
| `POST` | `/api/pastes` | `{ title, content, language, expires, burn, password, files: [ids] }` → `{ id, url, deleteToken }` |
| `GET` | `/api/pastes/:id` | Returns the snippet. Protected ones need `?token=` |
| `POST` | `/api/pastes/:id/unlock` | `{ password }` → `{ token }` (valid 1 hour) |
| `DELETE` | `/api/pastes/:id` | Needs the `x-delete-token` header |
| `GET` | `/raw/:id` | Plain text |
| `GET` | `/f/:fileId` | Attachment (`?dl=1` forces download) |

## Notes
- Storage is a JSON file plus an uploads folder, which is fine for personal or small-team use. For heavy traffic, swap the store in `server.js` for SQLite or Postgres and uploads for S3.
- Burn after reading counts the first non-owner view. A second person opening it within that minute can still see it.
- The "my codes" list and delete keys live in your browser's localStorage.

## Structure
- `server.js`: Express API, storage, uploads, housekeeping
- `public/`: static front end, no build step (`editor.js`, `view.js`, `me.js`, shared `common.js`, `style.css`)
