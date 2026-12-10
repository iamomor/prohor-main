# Poth / পথ — clickable design preview

Design proposal for PROHOR Module 07, for owner approval. **No `src/` changes.** Synthetic fixtures only; calls, messages, printing and external links are disabled.

Run locally (any static server):

```powershell
python -m http.server 8123 --directory docs/design/poth-preview
```

Open <http://localhost:8123/>.

| File | Purpose |
|---|---|
| `index.html` | Reviewer bar (walkthroughs A/B/C, widths 320–desktop, shell, fixtures) and views |
| `app.js` | Prototype app: Directory, Nearby, Plan a visit, emergency sheet, print preview, directions |
| `data.js` | Synthetic facilities, evidence states, checklist, birth questions |
| `boards.js` | State board, proposed visit brief, inactive reviewer boards, inventory, rationale, test tracker |
| `styles.css` | Quiet Garden / Original Rose / Morning Mist + higher contrast, using `--pro-*` token names |

Baseline audited: `prohor-finalist-build` @ `94e21eb` (main `cc9bc9e`). Status: prototype. Screen-reader, 400% zoom, forced-colors and user testing are untested. See the *Inventory & rationale* view.
