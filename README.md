<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/webhead-logo-on-dark.png" />
    <img src="apps/web/public/brand/webhead-logo-on-light.png" alt="webhead" width="320" />
  </picture>
</p>
<p align="center"><b>Work, time and leave in one place: webhead's fork of Plane</b></p>

<p align="center">
    <a href="https://webhead.at/"><b>webhead.at</b></a> •
    <a href="./docs/hr/en/README.md"><b>Time handbook</b></a> •
    <a href="./docs/agent-api/README.md"><b>Agent API</b></a> •
    <a href="./docs/google-drive.md"><b>Google Drive</b></a> •
    <a href="./docs/branding/README.md"><b>Branding</b></a>
</p>

## What this is

This repository is [webhead](https://webhead.at/)'s fork of [Plane](https://github.com/makeplane/plane), the open-source project management tool. Plane's own features (work items, cycles, modules, views, pages, analytics) are all here, and Plane's `preview` branch is merged in regularly, each time as a pull request of its own.

On top of that, the fork adds what webhead needs to run its work, hours and leave in the same system, and it carries webhead's identity instead of Plane's. It is not the upstream project, and Plane's maintainers do not support it: problems with this fork belong in this repository.

## What the fork adds

- **Time on work items.** Start a timer on a work item or add hours by hand. A person has one running timer at a time, and the hours add up per work item, per project and per person.
- **Working time and leave.** _My time_ is each person's month: one row for every day, what they were meant to work, what they worked, and the difference. Around it are absences and leave (with leave years and adjustments), public holidays, a month that is handed in, agreed and closed, a team view for the people who look after a team, and each person's working week and employment arrangement. The handbook is in [English](./docs/hr/en/README.md), [Deutsch](./docs/hr/de/README.md) and [فارسی](./docs/hr/fa/README.md).
- **Custom fields on projects.** A workspace defines the fields once, and every project holds its own values.
- **Perfex CRM integration.** Hours and timers go from Plane to the CRM, timers started there come back, and the CRM's projects and their ticket tasks appear in Plane. It is set up in the workspace settings and needs the companion module for Perfex CRM, which lives in its own repository.
- **Google Drive for files.** Connect the company's Drive once and every project gets a folder; the files put on its work items go there instead of the Plane server. See [docs/google-drive.md](./docs/google-drive.md).
- **Agent API.** An application you run, such as a chat bot, acts on behalf of one person who has agreed to it: it can read their days, hours, timer, leave, projects and work items and, with further scopes they approve, create and change work items and start or stop their timer. Plane can also tell the application when something happens. See [docs/agent-api](./docs/agent-api/README.md).
- **A log of who made each project.** Workspace administrators find it under _Workspace settings → Project log_, and a project shows who made it and when (_CRM_ when the CRM did).
- **webhead's identity.** Logo, colour, icons, emails and links, with [what is where](./docs/branding/README.md) written down. The interface comes in 22 languages.

## Run it

### Locally, for development

You need:

- Docker Engine, running. `docker-compose-local.yml` starts the API, its workers and the services behind them (Postgres, Valkey, RabbitMQ and S3-compatible storage).
- Node.js 22.22.0 or newer (pinned in `.node-version`) and pnpm, activated through Corepack: `corepack enable pnpm`.
- Python 3.12 and [uv](https://docs.astral.sh/uv/), only if you run the API outside Docker.
- About 12 GB of RAM; with 8 GB the Docker build and the dependency install tend to fail.

Then:

```bash
./setup.sh                                   # creates the .env files, generates the secrets, runs pnpm install
docker compose -f docker-compose-local.yml up
pnpm dev                                     # in a second terminal
```

The web app is at <http://localhost:3000>, the admin (God mode) at <http://localhost:3001/god-mode/>, the published boards at <http://localhost:3002>, the live (collaboration) server at <http://localhost:3100> and the API at <http://localhost:8000>. Register as instance admin in God mode first, then sign in to the web app with the same account. [CONTRIBUTING.md](./CONTRIBUTING.md) explains the setup in more detail, and [AGENTS.md](./AGENTS.md) lists the commands, the code style and how the tests run.

### On a server

`docker-compose.yml` in the repository root **builds every service from this source** (web, admin, published boards, live, API, background workers and the proxy) and starts Postgres, Valkey, RabbitMQ and MinIO beside them. Create the `.env` files from the examples (`.env.example` and `apps/*/.env.example`; `./setup.sh` does that and also generates the secret key and the storage credentials), set your address and secrets, then:

```bash
docker compose up -d --build
```

The `migrator` service applies the database migrations whenever it starts, so after an update rebuild and start the stack again. Instance administrators configure the instance in [God mode](https://developers.plane.so/self-hosting/govern/instance-admin).

> **Do not use the `deployments/` folder for this fork.** Its installers (the CLI, all-in-one, Swarm and Kubernetes ones) come from Plane and pull Plane's own published images, which do not contain anything this fork adds.

## Contributing

Issues and pull requests for this fork belong in this repository. Branch off `preview` and open the pull request against `preview`; before pushing, run `pnpm check`, and for backend changes also `uv run ruff check .` in `apps/api` and the backend tests (see [AGENTS.md](./AGENTS.md)). New source files need the copyright header from [COPYRIGHT.txt](./COPYRIGHT.txt). [CONTRIBUTING.md](./CONTRIBUTING.md) is Plane's guide: where it sends you to Plane's issue tracker, forum or documentation, that is about Plane itself, not about this fork.

## Security

Please report a vulnerability in this fork privately to [hello@webhead.at](mailto:hello@webhead.at) and do not open a public issue or pull request for it. [SECURITY.md](./SECURITY.md) is Plane's policy and its addresses are Plane's: use them for problems in Plane itself.

## Licence

The software is licensed under the [GNU Affero General Public License v3.0](./LICENSE.txt), with no additional terms. It is Plane, copyright Plane Software, Inc. and contributors, and the notices in the files stay as they are. People who use a modified version over a network are entitled to its source (section 13 of the licence): this repository is that source, and the signed-in app links to it from its help menu. The licence grants no rights to Plane's name or logo, which is why the instance runs under webhead's own.

## Built with

[![React Router](https://img.shields.io/badge/-React%20Router-CA4245?logo=react-router&style=for-the-badge&logoColor=white)](https://reactrouter.com/)
[![Django](https://img.shields.io/badge/Django-092E20?style=for-the-badge&logo=django&logoColor=green)](https://www.djangoproject.com/)
[![Node JS](https://img.shields.io/badge/node.js-339933?style=for-the-badge&logo=Node.js&logoColor=white)](https://nodejs.org/en)
