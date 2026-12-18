# Setting Up Project Hub

This guide covers installing Project Hub, configuring it, filling it with demo data, and running it on a server.

## 1. Install

```bash
git clone https://github.com/chrismccoy/projecthub
cd projecthub
npm ci
```

`npm ci` installs the exact versions listed in `package-lock.json`.

## 2. Configure

Copy the example settings and edit them:

```bash
cp .env.example .env
```

| Setting                  | Required | What it does                                                                                                                                                                                         |
| ------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN_USER`             | Yes      | Username for the admin panel.                                                                                                                                                                        |
| `ADMIN_PASSWORD`         | Yes      | Password for the admin panel. Use a long, unique password. The example value from `.env.example` is refused.                                                                                         |
| `SESSION_SECRET`         | Yes      | Secret used to sign the login cookie. Use a random string of at least 32 characters. The example value from `.env.example` is refused.                                                               |
| `PORT`                   | No       | Port to listen on. Default `3000`.                                                                                                                                                                   |
| `APP_NAME`               | No       | Site name shown in page titles, the logo and the footer. Default `Project Hub`.                                                                                                                      |
| `HOME_TITLE`             | No       | The big heading in the home page banner, for example `My Projects`. Default: the site name.                                                                                                          |
| `HOME_SUBTITLE`          | No       | Line of text under the home title at the top of the home page. Default `Pick a project to see its features and full version history.`                                                                |
| `CATEGORIES_SUBTITLE`    | No       | Line of text under the heading on the Categories page. Default `Browse projects by what they help you do.`                                                                                           |
| `FEATURED_SUBTITLE`      | No       | Line of text under the heading on the Featured page. Default `Hand-picked projects worth a look.`                                                                                                    |
| `FOOTER_TEXT`            | No       | Footer text on public pages. `{year}` becomes the current year and `{name}` the site name. Default `© {year} {name}. All rights reserved.`                                                          |
| `LOGO_ICON`              | No       | Icon shown in the logo beside the site name. Use one of the icon names offered for categories, for example `cubes`, `rocket` or `code`. Default `cubes`.                                             |
| `MORE_PROJECTS`          | No       | How many random other projects to show under "More projects" on each project page, from `0` to `12`. `0` hides the section. Default `4`.                                                             |
| `PER_PAGE`               | No       | How many projects or updates each public list page shows, from `1` to `100`. Default `12`.                                                                                                           |
| `ADMIN_PER_PAGE`         | No       | How many projects each admin dashboard page shows, from `1` to `200`. Default `25`.                                                                                                                  |
| `CARD_CATEGORY_POSITION` | No       | Where the category label sits on project cards: `bottom-left` (under the title) or `top-left` (top left corner of the card). On phones it always stays under the title. Default `bottom-left`.       |
| `PUBLIC_ORIGIN`          | No       | The public address of the site, for example `https://example.com`, with no path after it. When set, the canonical link and the structured data use it instead of the address the request came in on. |
| `TRUST_PROXY`            | No       | Set when the app runs behind a reverse proxy, for example `1` for one proxy.                                                                                                                         |
| `ADMIN_ALLOWED_IPS`      | No       | Comma-separated addresses or CIDR ranges allowed into the admin panel, for example `203.0.113.10, 198.51.100.0/24`. Empty lets every address reach the login page. Needs `TRUST_PROXY`.              |
| `DB_PATH`                | No       | Database file. Default `db/projecthub.sqlite`.                                                                                                                                                       |
| `UPLOADS_DIR`            | No       | Folder for uploaded screenshots and videos. Default `public/uploads`.                                                                                                                                |
| `NODE_ENV`               | No       | Set to `development` to show full error details. Leave it unset on a live server.                                                                                                                    |

The admin panel has a Settings page that overrides `APP_NAME`, `HOME_TITLE`, `HOME_SUBTITLE`, `CATEGORIES_SUBTITLE`, `FEATURED_SUBTITLE`, `FOOTER_TEXT`, `LOGO_ICON`, `MORE_PROJECTS`, `PER_PAGE`, `ADMIN_PER_PAGE` and `CARD_CATEGORY_POSITION` without a restart. A value saved there wins over `.env`. Clearing a field on the page removes the saved value, and the `.env` value is used again, or the built-in default when `.env` has none. If `HOME_TITLE` is empty in both places, the home banner uses the site name. All other settings stay in `.env` and need a restart to change.

When `TRUST_PROXY` is set, the reverse proxy should set (replace, not append) the forwarded host, for example nginx `proxy_set_header X-Forwarded-Host $host;`, because the canonical link uses it, unless `PUBLIC_ORIGIN` is set.

To generate a session secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The app refuses to start, and names the setting, when:

- `ADMIN_USER`, `ADMIN_PASSWORD` or `SESSION_SECRET` is missing;
- `ADMIN_PASSWORD` or `SESSION_SECRET` is still the example value from `.env.example`;
- `SESSION_SECRET` is shorter than 32 characters;
- `PUBLIC_ORIGIN` is not an `http` or `https` address without a path;
- `ADMIN_ALLOWED_IPS` holds an entry that is not an address or range;
- `ADMIN_ALLOWED_IPS` is set without `TRUST_PROXY`;
- `MORE_PROJECTS` is not a whole number from 0 to 12;
- `PER_PAGE` is not a whole number from 1 to 100;
- `ADMIN_PER_PAGE` is not a whole number from 1 to 200;
- `CARD_CATEGORY_POSITION` is not `bottom-left` or `top-left`;
- `LOGO_ICON` is not one of the icon names offered for categories.

When there are several problems, it lists each one on its own line.

## 3. Build the stylesheet

The compiled stylesheet `public/css/app.css` is committed, so this step is only needed after changing views, scripts or `src/tailwind.css`:

```bash
npm run build
```

## 4. Seed demo data (optional)

A new install starts with an empty database, which is created on first start. To fill it with demo projects:

```bash
npm run seed:demo
```

This writes, by default:

- 50 projects;
- feature lists with Markdown content, links and generated screenshots;
- one to eight changelog entries per project, dated in the past few months.

Some projects are left without content, so they only appear in the admin panel. A few have a changelog but no feature list.

Options:

| Option      | What it does                                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `--count N` | Number of projects, from 1 to 500. Default 50.                                                                               |
| `--force`   | Replace the projects and categories already in the database. Without it, the script stops if any project or category exists. |
| `--help`    | Show the options.                                                                                                            |

Pass options after `--`:

```bash
npm run seed:demo -- --count 10
npm run seed:demo -- --force
```

Notes:

- `--force` deletes every category, project, feature list and changelog entry in the database before writing the demo data. Back up first if the database holds real content (see Backups below).
- Demo screenshots are written to the uploads folder with names starting with `demo-`. Old demo screenshots are removed on each run; other uploads are left alone.
- The script uses `DB_PATH` and `UPLOADS_DIR` from `.env`, so it fills the same database the app uses.
- The demo content is the same on every run. Only the IDs and the dates, which count back from today, change.

## 5. Start the app

```bash
npm start
```

## 6. Run the tests

```bash
npm test
```

The tests use a temporary database and uploads folder, so they never touch your data.

## Starting over

To clear all content and load fresh demo data:

```bash
npm run seed:demo -- --force
```

To start with an empty site instead, stop the app, then delete the database files and uploads:

```bash
rm -f db/projecthub.sqlite db/projecthub.sqlite-wal db/projecthub.sqlite-shm
rm -rf public/uploads
```

The app creates a new, empty database and the upload folders on its next start.
