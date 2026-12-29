# Roles and the admin panel

PROHOR has four care roles and one platform role. They never mix.

| Role | Workspace | Sees |
| --- | --- | --- |
| Mother (মা) | `/app` | Her own pregnancy/baby records, reports, diary, sharing controls |
| Doctor (ডাক্তার) | `/provider` | Care requests a mother sent, only what she shared |
| Supporter (সহায়ক) | `/supporter` | Support tasks, only what the mother shared |
| Health worker (স্বাস্থ্যকর্মী) | `/provider` | Same consent rules as a doctor |
| Admin (অ্যাডমিন) | `/account/admin` | Platform management only — see below |

Rules that hold for every role:

- No role can open another role's workspace. A mother cannot open the
  provider, supporter or admin pages; a doctor, supporter or health
  worker cannot open the mother's modules.
- A doctor, supporter or health worker sees a mother's information only
  through Bondhon consent: she chooses the person, the information and
  the duration, and can withdraw it. Being a supporter or a subscriber
  never reveals the diary, chat history or health records.
- Doctor and health-worker accounts are reviewed before any patient
  information is available (provider applications, approved in the
  admin panel).

## Admin is not a care role

An admin account (`public.prohor_admins`) lives only in the admin panel:

- Signing in lands on `/account/admin`. The mother/provider/supporter
  workspaces and the care onboarding form redirect an admin back to the
  panel; the sidebar shows admin destinations only.
- The panel holds: overview counts, the user list (account metadata
  only — name, email, role, joined, last sign-in), doctor/CHW approval
  queue, user feedback inbox, and system status.
- An admin never sees health records, diary entries, reports or chat
  history. The admin RPCs (`prohor_admin_overview`,
  `prohor_admin_users`, migration `20261229140000_admin_panel.sql`)
  return metadata and counts only; there is no admin path into care
  data. A mother's records move only through her Bondhon consent.
- `ADMIN_EMAILS` (Vercel env) is only a bootstrap hint: it lets that
  email open the panel page to see why it is locked. Real admin access
  requires a row in `public.prohor_admins`, re-checked by every RPC.

## Registering an admin (owner runs on prahor-mvp)

```sql
insert into public.prohor_admins (user_id, note)
select u.id, 'owner admin' from auth.users u
join public.profiles p on p.user_id = u.id
where u.email = 'developeromor@gmail.com'
on conflict (user_id) do nothing;
```

The account must already exist (sign up or reset its password through
`/forgot-password`). After the insert, that account signs in straight
into the admin panel. Use a separate account for testing care roles —
an admin account has no mother/provider/supporter workspace.
