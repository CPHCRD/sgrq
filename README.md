[![Netlify Status](https://api.netlify.com/api/v1/badges/764b0b77-af7e-434b-bff7-263f1f00865d/deploy-status)](https://app.netlify.com/sites/sgrq/deploys)

# SGRQ

St. George’s Respiratory Questionnaire application for COPD patients.

Use it online at **[sgrq.netlify.app](https://sgrq.netlify.app/)**. The desktop (Electron) versions are deprecated and no longer maintained.

## How data is stored

Questionnaires are saved only in the user's browser, in IndexedDB (database `NeDB`, store `nedbdata`, key `./SGRQ-database-v1.db`). Nothing is sent to a server.

The data uses the append-only line format of NeDB 1.8, which versions 1.x used. Version 2 reads and writes the same format at the same location. This means:

- users keep their data when the site is updated;
- a rollback to version 1.x still reads everything written by version 2.

Do not change the site's domain, the storage key, or the format in [src/app/components/nedb-format.js](src/app/components/nedb-format.js): any of these makes existing data invisible to users. On first load, version 2 also saves an untouched copy of the version 1 data under `./SGRQ-database-v1.db.backup-before-v2`.

Users can export and import a JSON backup from the **Backup** page.

## Development

Requires Node.js 22 or later.

```
npm install
npm start          # development server
npm test           # unit tests (Vitest)
npm run build      # production build in dist/
npm run preview    # serve the production build
```

## Deployment

Netlify builds every push to `master` with the settings in [netlify.toml](netlify.toml). The same file sets the security headers, including the Content Security Policy.

## Authors

* Marco Gelpi, MD
* Jonathan Argentiero, Developer and maintainer
* Andreas Ronit, MD

See also the list of [contributors](https://github.com/cphcrd/sgrq/contributors).

## License

This application is free for use. You can copy and redistribute it as you wish.
