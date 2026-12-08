---
title: Containers and Isolation Levels
description: 'Choose between data-, process-, and container-level isolation, and run Docker Compose, Testcontainers, and Dev Containers without two worktrees colliding.'
---

Narrowleaf's local development needs no containers. [Cloudflare's local development](https://developers.cloudflare.com/workers/local-development/) runs your Worker through [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/), a simulator that implements the Workers runtime APIs with a local `workerd` process and stands in for bindings such as KV, R2, and D1. Local state lives inside the checkout, so there is no server to start.

> [!NOTE] Cloudflare-specific: no containers in local development
> The general idea is a local simulator standing in for backing services. On a hosted Node.js server, the equivalent is a database or queue you run yourself.

Your app may not be so lucky. If it needs a database server, a cache, or a queue, then two worktrees will both reach for port 5432 and the same data directory, and the second agent loses. This page is for that reader. It covers when a container is the right unit, and how to run [Docker Compose](https://docs.docker.com/compose/), [Testcontainers](https://node.testcontainers.org/), and [Dev Containers](https://containers.dev/) so checkouts stay out of each other's way. For the Cloudflare version of the same idea, read [Cloudflare Development Environments](cloudflare-development-environments.md).

## Data, process, or container

Isolation comes in three sizes. Start with the smallest that holds, and move up when you can name what leaked.

![A ladder of three isolation levels, smallest at the top, each a card with what it isolates and what it costs. Separate data in a shared process is marked as usually enough. Below it, separate process, then separate container. Between the cards, arrows say when to move up: when two checkouts need different server versions or settings, and when you need the server's operating system dependencies pinned. A closing note says a container is not a security boundary by default.](assets/containers-and-isolation-levels-ladder.svg)

| Level                             | What it isolates                                | What it costs                                      | Move up when                                               |
| --------------------------------- | ----------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------- |
| Separate data in a shared process | Rows, a database, or a key prefix               | Almost nothing. One server, many names             | Two checkouts need different server versions or settings   |
| Separate process                  | A server per checkout, each with its own files  | A process and a port per checkout                  | You need the server's operating system dependencies pinned |
| Separate container                | Filesystem, network namespace, and process tree | A container runtime, image pulls, and slower start | You need a boundary around what the process can reach      |

The first row is usually enough. A [database per checkout](isolating-databases-and-backing-services.md#postgresql-a-database-per-checkout) on one shared [PostgreSQL](https://www.postgresql.org/) server stops two worktrees from sharing rows without starting a second server. The [worktree isolation table](worktrees.md#choose-the-smallest-isolation-boundary-that-holds) makes the same argument for the whole checkout.

## Docker Compose, one project per worktree

Compose groups the containers, networks, and volumes of an application under a **project name**. Its [documentation](https://docs.docker.com/compose/how-tos/project-name/) says the name is what keeps environments apart, and gives a copy per feature branch as an example. The [default network](https://docs.docker.com/compose/how-tos/networking/) is named `<project-name>_default`, so two projects get two networks.

By default the project name comes from the directory name, and in a worktree that is whatever you called the folder. Set it deliberately. Compose resolves it in this order: the `-p` flag, the `COMPOSE_PROJECT_NAME` environment variable, the top-level `name:` in the Compose file, then the directory's base name. Names may contain only lowercase letters, digits, dashes, and underscores, and must start with a letter or digit. The worktree identifier from the [Worktrees](worktrees.md#make-a-fresh-checkout-runnable) lesson, `narrowleaf-workshop-a`, already fits.

```sh
docker compose -p narrowleaf-workshop-a up --detach
docker compose -p narrowleaf-workshop-a down --volumes
```

The `--volumes` flag on `down` removes named volumes declared in the Compose file, which is how the checkout's data goes away with it. Without it, the volume outlives the containers: an orphan with the right name and no owner. `docker compose ls` lists running projects, which is where [finding and collecting orphans](resource-lifecycle.md#find-and-collect-orphans) starts.

The trap is `container_name`. The [services reference](https://docs.docker.com/reference/compose-file/services/) says Compose will not scale a service beyond one container when the file sets one, and a fixed name is the same collision as a fixed port, one layer down. Leave it out.

## Let Docker choose the host port

Take a [Redis](https://redis.io/) cache. A fixed `6379:6379` mapping means the second checkout cannot start. Publish only the container port instead, and the [Compose reference](https://docs.docker.com/reference/compose-file/workload-spec/) says the container runtime allocates an unassigned port on the host.

```yaml
services:
  cache:
    image: redis:8
    ports:
      - '6379'
```

Then ask Docker which port it chose. [`docker compose port`](https://docs.docker.com/reference/cli/docker/compose/port/) takes a service and the container's port and prints the public one.

```sh
docker compose -p narrowleaf-workshop-a port cache 6379
```

Don't hard-code the answer. Read it at startup and write it where the rest of your tooling looks, which is the job of the [environment manifest](agent-ready-development-environments.md#describe-the-environment-in-a-file-a-program-can-read). Inside the Compose network, services reach each other on the container port, so only code running on your machine needs the chosen number.

## Testcontainers, containers owned by the test run

Compose is for the environment you develop in. **Testcontainers** is a library that starts throwaway containers from inside a test, so the run that needs a server also owns it. Its [documentation](https://node.testcontainers.org/features/containers/) says each exposed container port is bound to a random free port on the host, which avoids conflicts when tests run in parallel.

```ts
import { GenericContainer } from 'testcontainers';

const container = await new GenericContainer('redis:8').withExposedPorts(6379).start();

const port = container.getMappedPort(6379);

// Run the tests against `port`, then:
await container.stop();
```

Stopping is your job in the happy path. Automatic cleanup covers the unhappy one, where the process exits unexpectedly or a container is left running, and `.withAutoCleanup(false)` turns it off for one container. Leave it on. Testcontainers needs a container runtime, and the documentation lists [Docker, Podman, Colima, and Rancher Desktop](https://node.testcontainers.org/supported-container-runtimes/).

Reach for it only when a test needs a real server that an in-process stand-in can't imitate. A container is a lot of startup time to spend on a question a file could answer.

## Dev Containers, the toolchain in a container

A **development container** puts your editor and tools inside a container, described by a `devcontainer.json`, usually at `.devcontainer/devcontainer.json`. It pins the operating system packages and the toolchain. The [file's properties](https://containers.dev/implementors/json_reference/) let it name an `image` or a `build`, add `features`, set `containerEnv`, declare `mounts`, and list `forwardPorts` to forward from the container to your machine.

That is toolchain isolation, and it is all it is. A Dev Container does not give a checkout its own database, and it does not pick a free port for you. If two checkouts each open a Dev Container that forwards the same port, you have rebuilt the original collision inside a nicer wrapper. If the container runs through Compose, give each checkout its own project name and let Docker choose the ports, as above.

## Operational isolation is not security isolation

Everything so far is **operational isolation**: two checkouts do not trip over each other. **Security isolation** is a different question: what can the process reach if it misbehaves, or if it was told to misbehave by something it read?

A container that shares host credentials still has those credentials. Mount your home directory, forward your SSH agent, or pass a token in the environment, and the container is a convenient box around the same blast radius. The [blast radius section](the-enforcement-ladder.md#blast-radius) says the useful version is a container with host credentials outside it and no sensitive data in the workspace.

If the question is whether two runs will collide, project names and ephemeral ports are enough. If it is what the agent can touch, count the mounts, the environment variables, and the network.
