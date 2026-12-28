# ARTA.Gestao.Sys

Starts the whole ARTA Gestão de Empresas with one command, and tests it in a browser as a person would use it.

```bash
make up
```

It needs Docker, Git and Make. When it ends, open http://localhost:5173, create an account and register a company (any
valid CNPJ works, such as 11.222.333/0001-81). To turn on emails, reading
photos, the assistant and the connections, which begin off, open the backoffice in http://localhost:5174 and choose
"Ada Admin". There is also how to find an account and open the app as its user.

| Address | |
|---|---|
| http://localhost:5173 | The app |
| http://localhost:5001/health | The API |
| http://localhost:5174 | The backoffice. Choose "Ada Admin" to enter, without a password |
| http://localhost:8025 | The emails, which aren't really sent |

The plans are off in a new system. To see them, turn the feature `plans` on in the backoffice, and register plans in
"Plans". What is paid goes to a pretend Stripe, where one button pays and no money moves.

How everything fits together: [docs/architecture.md](docs/architecture.md).

## The services

| Folder | Repository | |
|---|---|---|
| `web` | [ARTA.Gestao.WEB](https://github.com/ArielMAJ/ARTA.Gestao.WEB) | The app |
| `api` | [ARTA.Gestao.API](https://github.com/ArielMAJ/ARTA.Gestao.API) | Companies, services, expenses and AI |
| `sso` | [ARTA.SSO](https://github.com/ArielMAJ/ARTA.SSO) | Accounts and logins |
| `notifications` | [ARTA.Notifications](https://github.com/ArielMAJ/ARTA.Notifications) | Emails |
| `flags` | [ARTA.Flags](https://github.com/ArielMAJ/ARTA.Flags) | What is on, and for whom |
| `credits` | [ARTA.Credits](https://github.com/ArielMAJ/ARTA.Credits) | What each company can spend with the AI |
| `billing` | [ARTA.Billing](https://github.com/ArielMAJ/ARTA.Billing) | The plans, and their payments |
| `support` | [ARTA.Support](https://github.com/ArielMAJ/ARTA.Support) | The tickets of who asks for help, which go to Jira |
| `backoffice-web` | [ARTA.Backoffice.WEB](https://github.com/ArielMAJ/ARTA.Backoffice.WEB) | Where every app is taken care of |
| `backoffice-api` | [ARTA.Backoffice.API](https://github.com/ArielMAJ/ARTA.Backoffice.API) | Its server |

`make up` gets each one at the version in `FOLDER.version`: a branch, a tag or a commit. They aren't submodules, because
some of the repositories name commits with SHA-256 and others with SHA-1, and Git can't mix them. To work on one of them,
change the files in its folder, or replace the folder with a link to yours: then it is used as it is.

## AI

By default a pretend model answers, always the same, so nothing costs money and nothing needs a key. To read real photos,
copy `.env.example` to `.env`, fill in one of the two options in it, and run `make up` again.

## Tests

```bash
make up-e2e   # a new system. It deletes the data of the last one
make e2e          # or only one file: make e2e ONLY=backoffice
```

They create accounts and companies, read the emails and open their links, change forms, connect an assistant by OAuth, create and delete a feature in the backoffice, subscribe
to a plan and pay for it in the pretend Stripe, and check the size of a phone and of a computer. Each service runs them too, with its change and the `dev` of the others.

## Never on a server

`account/server.mjs` pretends to be the ARTA account for the backoffice, and lets anyone be an admin. `pay/server.mjs` pretends to be Stripe, and says that everything was paid. The keys in `docker-compose.yaml` are public. All of this is only for your own computer.
