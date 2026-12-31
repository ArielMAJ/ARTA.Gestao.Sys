# Architecture

From the outside to the inside, in the levels of the [C4 model](https://c4model.com). A change that makes one of these
diagrams wrong also changes the diagram, in the same pull request. Each service has its own page:
[API](https://github.com/ArielMAJ/ARTA.Gestao.API/blob/main/docs/architecture.md),
[its AI](https://github.com/ArielMAJ/ARTA.Gestao.API/blob/main/docs/ai.md) and
[app](https://github.com/ArielMAJ/ARTA.Gestao.WEB/blob/main/docs/architecture.md).

## 1. Context

```mermaid
flowchart LR
    owner(["Who runs a company"]) --> system
    team(["Who works in it"]) -->|"their own services"| system
    platform(["Who takes care of the platform"]) -->|"accounts, companies, features, prices"| backoffice["ARTA.Backoffice"]
    backoffice -->|"takes care of it, and opens it as a user"| system
    assistant["Claude, Gemini CLI, ..."] -->|"MCP, with what a person allowed"| system
    system["ARTA Gestão de Empresas"] --> gemini["Gemini"]
    system --> email["Email server"]
```

## 2. Containers

```mermaid
flowchart TD
    browser(["Browser or phone"]) --> web["ARTA.Gestao.WEB<br/><i>React Native</i>"]
    browser --> api
    assistant["Another assistant"] -->|"/mcp"| api["ARTA.Gestao.API<br/><i>FastAPI</i>"]
    api --> database[("PostgreSQL")]
    api --> redis[("Redis<br/><i>limits</i>")]
    api -->|"whose login is this?"| sso["ARTA.SSO"]
    api -->|"what is on?"| flags["ARTA.Flags"]
    api -->|"can this company use the AI?"| credits["ARTA.Credits"]
    api -->|"what does its plan allow?"| billing["ARTA.Billing"]
    billing -->|"the use of the AI of each plan"| credits
    billing --> stripe["Stripe"]
    api -->|"help with this"| support["ARTA.Support"] --> jira["Jira"]
    api -->|"this was shared with you"| notifications["ARTA.Notifications"]
    sso -->|"confirm your email"| notifications
    platform(["Who takes care of every app"]) --> backoffice["ARTA.Backoffice<br/><i>site and API</i>"]
    backoffice -->|"changes, with an admin key"| flags
    backoffice --> credits
    backoffice --> billing
    backoffice -->|"accounts, and opening the app as one of them"| sso
    backoffice -->|"companies and limits of the AI"| api
    api --> gateway["Vercel AI Gateway, or Google"] --> gemini["Gemini"]
```

The six ARTA services serve other projects too. Each project has its own key in them, and only its own logins, flags and credits.

## 3. Who decides what

| | Decides |
|---|---|
| ARTA.SSO | Who the person is, if the login still works, in which devices the account is open, and if support can open the app as them. How long a login lasts and in how many devices is chosen for each app in the backoffice |
| ARTA.Gestao.API | In which companies the person is, with which role |
| PostgreSQL | That a request for one company never reads another one |
| ARTA.Flags | What is on, changed in the backoffice |
| ARTA.Credits | How much of the AI each company can use, with rules changed in the same place |
| ARTA.Billing | Which plan each company has, and what was paid. What each limit counts is only known by ARTA.Gestao.API |
| ARTA.Support | What happened to each ticket, as the team moves it in Jira |

## 4. Emails turned off

`emails` is one flag, and everything that depends on it follows:

```mermaid
flowchart LR
    flag{"emails"}
    flag -->|on| confirm["New accounts confirm the address"]
    flag -->|on| reset["Forgot password"]
    flag -->|on| invite["Invitations and shared services by email"]
    flag -->|off| free["Accounts work at once"]
    flag -->|off| hidden["Forgot password isn't shown"]
    flag -->|off| link["Invitations by a link to copy"]
```

## 5. Support opens the app as a user

```mermaid
sequenceDiagram
    actor S as Support
    participant B as ARTA.Backoffice
    participant L as ARTA.SSO
    participant W as App, in a new tab
    participant A as ARTA.Gestao.API
    S->>B: as this user, only to look or also to change, and why
    B->>L: is it on for this app? Keeps who, as whom and why
    L-->>W: through the backoffice, a code that works once
    W->>A: the code
    A->>L: the code, with the key of the app
    L-->>A: a login with a mark, for 30 minutes
    A->>A: writes it in the history of the companies of the user
    Note over A: Each request: can a visit do this?
```

Only the work of the company can be changed. The way in, the team, the money and the integrations are only of the user. It
ends with the button, the time, the switch of the app, or when the account of the user or of the support is blocked, and
never comes back. `e2e/tests/visits.spec.ts` tries to get around each of these.

## 6. Only on your computer

One Postgres has a database for each service, a [Mailpit](https://mailpit.axllent.org) keeps the emails, and `ai/server.mjs`
pretends to be the AI Gateway, and `pay/server.mjs` to be Stripe, with its webhooks. `account/server.mjs` pretends to be the site of the ARTA account, where people log in to
the backoffice. The real one is tested in ARTA.SSO. Online, each service has its own database, and all of them are in São Paulo.
