---
title: Running OpenClaw on Railway with Tailscale
description: Deploy a private OpenClaw Gateway on Railway with no public URL, reachable only through Tailscale Serve on your own tailnet.
---

[Railway](https://railway.com?referralCode=kinney) is a convenient place to run an always-on Gateway: you don't manage a server, and volumes keep your state between deploys. A typical Railway deploy, though, gives the Gateway a public URL, and that's the opposite of what we want for something that can read your files and use your accounts.

This lesson uses [`stevekinney/openclaw-railway-template`](https://github.com/stevekinney/openclaw-railway-template), a minimal deployment with **no public domain at all**. One Railway service, `openclaw`, runs everything: the Gateway listens only on loopback inside the container, Tailscale runs next to it, and OpenClaw manages Tailscale Serve itself, so the only way in is `https://<machine-name>.<your-tailnet>.ts.net`.

```text
 Mac app / browser / phone          (devices on your tailnet)
            │
            │  WireGuard (Tailscale)
            ▼
 ┌──────── openclaw service (one container, no public domain) ────────┐
 │                                                                    │
 │  tailscaled (userspace)                                            │
 │     │                                                              │
 │     ▼                                                              │
 │  OpenClaw-managed Serve, HTTPS :443                                │
 │     │                                                              │
 │     ▼                                                              │
 │  Gateway on 127.0.0.1:18789        health relay :8080              │
 │                                    (probe paths only)              │
 │                                                                    │
 │  volume: /data (OpenClaw state + Tailscale identity)               │
 └────────────────────────────────────────────────────────────────────┘
```

> [!NOTE] Same idea as the previous lesson
> In [Connecting to Your OpenClaw Securely with Tailscale](connecting-securely-with-tailscale.md), the Gateway manages Tailscale itself with `gateway.tailscale.mode: serve`. This template does the same thing on Railway. Its job is to get `tailscaled` running inside the Gateway's container (userspace networking, identity on the volume) so OpenClaw's built-in integration works as it does on a VPS.

## How Tailscale Fits in One Container

Railway gives a container no TUN device and no extra network capabilities, so the template runs `tailscaled` in **userspace networking** mode as the unprivileged `node` user. A small sidecar starts it and stops the container if it dies, so Railway restarts Tailscale and the Gateway together. The same sidecar relays Railway's deploy health check. The Gateway stays on loopback and OpenClaw claims Tailscale Serve on port 443, so nothing else on Railway's private network can reach it. A Tailscale **subnet router** was rejected because it would expose every service in the Railway environment to your tailnet.

Forwarded and `Tailscale-*` headers are only accepted on OpenClaw's own managed Serve listener, where they are verified with `tailscale whois`.

## Before You Start

You'll need:

- A [Railway](https://railway.com?referralCode=kinney) account on a paid plan (the volume is larger than the free tier allows) and the [Railway CLI](https://docs.railway.com/cli), 5.42.1 or newer: `brew install railway`, then `railway login`. You need the CLI from Step 5 on.
- A tailnet with **MagicDNS** and **HTTPS Certificates** turned on, as described in the previous lesson. Note your tailnet's DNS name in the admin console under **DNS**. It looks like `tail1234.ts.net`.
- An API key for a model provider. The examples use Anthropic.

## Step 1: Prepare Your Tailnet's Access Policy

Do this before anything gets deployed. In the [admin console](https://login.tailscale.com/admin), open **Access controls** and add a tag, plus a grant that lets only you reach the Gateway. Replace `you@example.com` with your Tailscale login:

```jsonc
{
  "tagOwners": {
    "tag:openclaw": ["autogroup:admin"],
  },
  "grants": [
    // Only the operator's devices may reach the Gateway, and only over HTTPS.
    { "src": ["you@example.com"], "dst": ["tag:openclaw"], "ip": ["tcp:443"] },
  ],
  "tests": [{ "src": "you@example.com", "accept": ["tag:openclaw:443"] }],
}
```

Merge this into your existing policy instead of replacing it. Add `tcp:8443` if you'll use the template's `gog-login` helper, and `tcp:32768-38768` if you want OpenClaw portals. If you'd rather not use a tag, see [Prefer Not to Tag?](#prefer-not-to-tag) in Step 2.

Three things to check:

- If your policy still has the default allow-all rule (`"src": ["*"], "dst": ["*:*"]`), **every member of your tailnet can reach the Gateway, and the dashboard signs them in with their Tailscale identity, no token needed**. Narrow it.
- The Gateway's machine gets no grants of its own, so even if the Gateway were compromised, it couldn't open connections to anything else on your tailnet.
- Check who your policy lets use Funnel (`nodeAttrs` with `"attr": ["funnel"]`). New tailnets grant it to every member's machines. A tagged machine isn't covered by that grant, so tag this one and never add `tag:openclaw` to a `funnel` target.

## Step 2: Generate an Auth Key

The `openclaw` service needs a one-time key so its container can join your tailnet on first boot without anyone logging in by hand. Go to **Settings → Keys → Generate auth key**.

![The Tailscale Generate auth key dialog with Reusable, Ephemeral, and Tags toggles](assets/tailscale-generate-auth-key-dialog.png)

Set it up like this:

| Setting      | Value                  | Why                                                                                       |
| ------------ | ---------------------- | ----------------------------------------------------------------------------------------- |
| Reusable     | **Off**                | The key is used once. After that, the node's identity lives on its volume.                |
| Expiration   | **1 day**              | It only has to last until the first deploy. (The dialog defaults to 90 days.)             |
| Ephemeral    | **Off**                | An ephemeral machine disappears when it disconnects, including during every redeploy.     |
| Pre-approved | **On** if required     | Turn it on if your tailnet requires device approval, so the node isn't left waiting.      |
| Tags         | **On**: `tag:openclaw` | Tagged machines only get the access your policy grants, and their node keys don't expire. |

Copy the key when it's shown. Tailscale won't show it in full again.

> [!WARNING]
> Treat the key like a password. Anyone who has it can add a machine to your tailnet. Don't paste it into chat or commit it, and use the one-day expiration so a leaked key is quickly worthless.

### Prefer Not to Tag?

Tagging is recommended, but it isn't required. If you'd rather not edit your policy's `tagOwners`, leave **Tags** off in the dialog and the node joins as a regular machine owned by your user. Everything else in this lesson works. Three things change:

1. **You have to disable key expiry yourself.** Untagged nodes expire after 180 days by default, and then the container is logged out of your tailnet and won't start again until you give it a new `TS_AUTHKEY`. After the machine joins, open it in the admin console and choose **Disable key expiry** (**Machines → ⋯ → Disable key expiry**). Tagged nodes skip this step.
2. **The Step 1 grant won't match.** It targets `tag:openclaw`, which an untagged node doesn't have. Skip the `tagOwners` block, and once the machine appears, point the grant at it directly:

   ```jsonc
   {
     "grants": [
       {
         "src": ["you@example.com"],
         "dst": ["<gateway-tailnet-ip>"],
         "ip": ["tcp:443"],
       },
     ],
     "tests": [{ "src": "you@example.com", "accept": ["<gateway-tailnet-ip>:443"] }],
   }
   ```

   You'll find the IP on the machine's page in the admin console.

3. **The node carries your identity.** A tagged node gets only the access your policy grants it, and this one is granted none. An untagged node is _you_ as far as the policy is concerned, so a compromised Gateway container could reach whatever your account can. The template's documentation doesn't walk through this case, so treat it as Tailscale's general behavior rather than something the template guarantees. If your policy is still the default allow-all, that means everything on your tailnet, so narrow it either way.

For a Gateway that can run commands, the tag is cheap insurance. On a small personal tailnet with a tight policy, going without is a reasonable trade.

## Step 3: Deploy the Template

Open the [OpenClaw Private Gateway template](https://railway.com/deploy/openclaw-private-gateway?referralCode=kinney) on Railway and fill in two variables:

| Variable                        | Value                                           |
| ------------------------------- | ----------------------------------------------- |
| `OPENCLAW_MACHINE_DISPLAY_NAME` | a name for this Gateway, such as `Work Gateway` |
| `TS_AUTHKEY`                    | the key from Step 2                             |

OpenClaw's apps show the display name as you typed it. Its lowercase, hyphenated form becomes the machine name on your tailnet, so `Work Gateway` becomes the machine `work-gateway` and the address `https://work-gateway.<your-tailnet>.ts.net`. The rest of this lesson writes that as `<machine-name>`. Give each deployment its own display name. The Gateway token (`OPENCLAW_GATEWAY_TOKEN`) is generated for you.

Wait for the `openclaw` service to turn green. That takes about four minutes, because the first build pulls a large image. When it finishes, a machine named after your Gateway (`work-gateway`) shows up in your tailnet's **Machines** page, and the deploy log prints the address: `the Gateway will be at https://work-gateway.<your-tailnet>.ts.net/`.

If your tailnet already has a machine with that name, Tailscale adds a suffix (`work-gateway-1`). The address follows it and nothing needs editing. To get the plain name back, remove the stale machine and rename the new one in the admin console.

> [!NOTE] Want to deploy from your own fork?
> The repository also describes the service and its volume with Railway Infrastructure as Code in `.railway/railway.ts`. Use that if you plan to change the code. The template's `documentation/DEPLOYMENT.md` walks through it.

## Step 4: Check the Tailnet Side

From a tailnet device that your policy allows:

```sh
tailscale ping <machine-name>
curl -fsS https://<machine-name>.<your-tailnet>.ts.net/healthz
```

You should get a reply from `tailscale ping`, and `curl` should print `{"ok":true,"status":"live"}`. The first HTTPS request can take 15 seconds or more while Tailscale issues the certificate.

Then run the same `curl` from a device your policy **doesn't** allow. It should time out. That's the access policy doing its job, so check it as carefully as you check the success case.

Finally, open the Railway dashboard and look at the `openclaw` service's **Settings → Networking**. There should be no domain and no TCP proxy.

## Step 5: Finish Setting Up the Gateway

At this point the Gateway is running, but it doesn't have a model provider yet. Link the Railway CLI to the project, register an SSH key, and confirm you can reach the container:

```sh
railway link
railway ssh keys add --key ~/.ssh/id_ed25519.pub
railway ssh --service openclaw -- openclaw health
```

The first `railway ssh` asks you to trust `ssh.railway.com`. Railway doesn't publish host-key fingerprints, so you can only accept it the first time.

Add your model provider key. Copy it to the clipboard, then:

```sh
pbpaste | tr -d '\n' | railway variable set ANTHROPIC_API_KEY --stdin --service openclaw
```

When that deploy turns green, run non-interactive onboarding inside the container:

```sh
railway ssh --service openclaw -- openclaw onboard --non-interactive --accept-risk --skip-health \
  --mode local --auth-choice apiKey --secret-input-mode ref \
  --gateway-auth token --gateway-token-ref-env OPENCLAW_GATEWAY_TOKEN \
  --gateway-bind loopback --skip-channels --no-install-daemon
```

Onboarding changes a setting that needs a restart. Railway is the supervisor here, so the Gateway exits cleanly and Railway starts it again in about 30 seconds. Then check that the agent answers:

```sh
railway ssh --service openclaw -- openclaw agent --agent main --message "Reply with exactly: OK"
```

For a provider other than Anthropic, set its key variable instead and change `--auth-choice`. `openclaw onboard --help` lists the options.

## Step 6: Connect Your Devices

Everything uses one address:

```text
wss://<machine-name>.<your-tailnet>.ts.net
```

There is no plaintext fallback. The Gateway listens only on loopback inside the container, and Tailscale Serve on port 443 is the only way in, which is why HTTPS certificates have to be on for your tailnet.

### The macOS app

1. In the menu bar, open **Connection…**.
2. Under **OpenClaw runs**, choose **Remote (another host)**.
3. Choose **Gateway address or setup code** and enter the `wss://` address.
4. Enter the Gateway token, which you can read from the `openclaw` service's variables in Railway.
5. Choose **Save connection**, then **Test**.

The first test reports that pairing is required. That's expected.

### Approve the device

The Mac app and phones still pair as devices, and nothing from the tailnet is approved automatically for them. Approve each pending request from the Gateway, or in the dashboard under **Settings → Devices**:

```sh
railway ssh --service openclaw -- openclaw devices list
railway ssh --service openclaw -- openclaw devices approve <requestId>
```

The Mac app files two requests, one for the operator role and one for the node role. Approve both. It will then ask for permission to expose commands on your Mac, including running shell commands. Read that prompt carefully before approving it. The [paired node lesson](connecting-a-remote-node.md) walks through what you're agreeing to.

### Browsers and phones

- **A browser:** open `https://<machine-name>.<your-tailnet>.ts.net/` on a tailnet device. The dashboard signs you in with your Tailscale identity, with no token and no approval step. Anyone your access policy lets reach the machine can do the same, which is why Step 1 matters. To require the token in browsers too, run `railway ssh --service openclaw -- openclaw config set gateway.auth.allowTailscale false`.
- **iOS and Android:** with the phone on your tailnet, run `railway ssh --service openclaw -- openclaw qr` and scan the code in the OpenClaw app. Add `--limited` to withhold administrative access from the phone. The code contains a short-lived token, so don't post it anywhere.

Pairing records are stored on the Gateway's volume, so they survive redeploys.

## Step 7: Clean Up

- **Drop the auth key.** Once the machine has joined, you can delete `TS_AUTHKEY` from the `openclaw` service. A used one-time key is useless anyway.
- **Check key expiry.** If you tagged the key, the node never expires. If you didn't, disable key expiry on the Gateway's machine in the admin console, or it will be logged out of your tailnet after 180 days.
- **Turn on backups.** In the `openclaw` service, open **Backups** and enable daily backups if your plan offers them (the Hobby plan didn't when the template was tested). The volume holds OAuth tokens, pairing records, conversation history, and the Tailscale node key. On any plan, `openclaw backup create` makes a portable archive. The template's `documentation/UPGRADING.md` has the exact command.
- **Audit.** Run the security audit. Expect 0 critical findings and one warning, `gateway.trusted_proxies_missing`. That warning is expected with OpenClaw-managed Serve, so leave it. Don't add `127.0.0.1` to `gateway.trustedProxies` to silence it:

  ```sh
  railway ssh --service openclaw -- openclaw security audit
  ```

Then keep going with the rest of the course: [add a channel](adding-telegram-as-a-channel.md) and [choose a DM policy](choosing-a-dm-policy.md), and tighten what the agent is allowed to run.

## How Tailscale Runs in the Container

You don't need to touch any of this to use the template, but it explains the behavior. The image copies the `tailscale` and `tailscaled` binaries from the official Tailscale image. On each start the entrypoint logs in with `TS_AUTHKEY` only if the node is logged out. A small sidecar runs `tailscaled` in userspace mode as the `node` user, relays Railway's deploy health check on port 8080, and stops the container if `tailscaled` dies so Railway restarts both. The Gateway starts with `--bind loopback --tailscale serve --auth token` and claims HTTPS on port 443 of the machine's MagicDNS name. There is no Serve config in the repository.

The environment variables that matter:

| Variable                        | What it does                                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `OPENCLAW_MACHINE_DISPLAY_NAME` | The Gateway's name. Its lowercase, hyphenated form is the machine name requested at first login.      |
| `TS_HOSTNAME`                   | Optional override of that machine name.                                                               |
| `TS_AUTHKEY`                    | Used only when the node is logged out: first boot, or after the machine was removed from the tailnet. |
| `TS_STATE_DIR`                  | `/data/tailscale`: the node key and certificates, stored on the volume.                               |
| `TS_SOCKET`                     | The CLI's default socket, so `tailscale` and OpenClaw find the daemon.                                |
| `TS_DEBUG_MTU=1236`             | Shrinks tunnel packets to fit Railway's network. See the troubleshooting table.                       |

Because the node's identity lives on a volume, redeploys and restarts keep the same machine, address, and certificate.

## Who Knows Who You Are?

When you connect from your Mac, your phone, and a browser, it's natural to assume something knows they're all you. Three different layers each know something different, and it's worth keeping them straight.

| Layer                 | What it knows                                    | What it decides                                                              |
| --------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------- |
| **Tailscale**         | Which user owns each device on the tailnet       | Whether a device can reach the Gateway, and who can sign in to the dashboard |
| **The Gateway token** | Nothing about you. It's a shared secret          | Whether the Mac app, the CLI, or an HTTP API client may talk to the Gateway  |
| **Device pairing**    | One device's own key, which you approved by hand | What that particular device is allowed to do                                 |

**Tailscale** is the only layer that knows your devices belong to the same person. Every device on your tailnet has an identity tied to your login, and your access policy (`"src": ["you@example.com"]`) is checked against it. That's how your Mac, phone, and laptop all count as "you," and how a stranger's device gets turned away before it ever touches the Gateway.

**The Gateway can ask Tailscale who you are.** Tailscale runs in the same container, and OpenClaw's managed Serve listener checks each browser's identity header against the local Tailscale daemon (`tailscale whois`). That's how the dashboard signs you in without a token. Only the dashboard works this way: the HTTP API always needs the token, and Tailscale identity doesn't bypass pairing for the Mac app, phones, or node hosts.

So the Gateway builds its picture of you from three things:

- **Your tailnet identity** signs in browsers to the dashboard, subject to your access policy.
- **The token** is a shared secret for everything that isn't a browser on your tailnet: the Mac app, the CLI, and the HTTP API.
- **Device pairing** gives each client its own key pair. A new device stays pending until you approve it, and a connection without a paired device identity gets no operator scopes. A client with only the token can call `health` but not read the configuration.

The result is that OpenClaw sees your Mac app and your phone as **separate devices**. They're approved separately and revoked separately. Browsers on your tailnet are the exception: a verified Tailscale identity signs them in without the token or an approval step, unless you set `gateway.auth.allowTailscale` to `false`.

That has a few practical consequences:

- **Your tailnet policy and the token together are what "is you."** Keep the policy narrow, keep the token sealed in Railway, and rotate it if it leaks.
- **Revoke by device.** To cut off a lost phone without touching your other devices, revoke just that one:

  ```sh
  railway ssh --service openclaw -- openclaw devices list
  railway ssh --service openclaw -- openclaw devices revoke --device <id> --role <role>
  ```

This is the same arrangement as the [previous lesson](connecting-securely-with-tailscale.md): Tailscale runs next to the Gateway, so OpenClaw can ask the local Tailscale daemon who is connecting and use that for Control UI sign-in.

## Trade-offs to Know About

- **Tailscale runs as the same user as the agent.** Anything that can run code as `node`, including the agent's shell, can talk to the local Tailscale daemon. Keep exec policy tight.
- **Your tailnet policy is your dashboard login.** Anyone it lets reach the machine on port 443 gets an operator session.
- **Anyone with Railway access has a root shell.** Project members can `railway ssh` into the container. The volume holds tokens and history, so limit who is on the project.
- **Never enable Funnel for this node.** The image pins `--tailscale serve`, so OpenClaw never uses Funnel itself, but Tailscale runs as the same user as the agent, so `tailscale funnel` from the agent's shell would work if your tailnet allowed it. The only control is your policy's `funnel` node attribute: tag the machine (the default grant targets `autogroup:member`, which a tagged machine isn't), and never add `tag:openclaw` to a `funnel` target.

## Troubleshooting

Start with the logs:

```sh
railway logs --service openclaw
```

Lines from the template's own scripts start with `openclaw-railway:`. Tailscale's lines and OpenClaw's `[tailscale]` lines are in the same log.

| Symptom                                                                                    | Likely cause and fix                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The deploy fails and the log says `Tailscale is not logged in … and TS_AUTHKEY is not set` | First boot without a key, or the machine was removed from your tailnet. Generate a new auth key and set `TS_AUTHKEY` on the `openclaw` service.                                                                                                                                      |
| `Tailscale login failed`                                                                   | The key was already used, expired, or revoked. Generate a new one and set `TS_AUTHKEY` again.                                                                                                                                                                                        |
| `this machine is logged in to Tailscale but waits for approval`                            | Your tailnet requires device approval and the key wasn't pre-approved. Approve the machine in the admin console and redeploy.                                                                                                                                                        |
| The machine has a `-1` suffix                                                              | The name was taken, usually by an earlier deployment with the same display name. Everything follows the real name. Remove the stale machine and rename this one in the admin console, or point your clients at the suffixed name.                                                    |
| `curl` to the `https://<machine-name>.<your-tailnet>.ts.net` address times out             | Your device isn't allowed by the access policy, or the node is offline. Check the grant and run `tailscale ping <machine-name>`.                                                                                                                                                     |
| HTTPS never works and the Gateway fails to start Serve                                     | HTTPS certificates aren't enabled for the tailnet, and there's no plaintext fallback. Turn them on under **DNS**, then redeploy.                                                                                                                                                     |
| The log says `[tailscale] serve failed: Logged out.` and the Gateway exits                 | Tailscale lost its login while running. Redeploy. If the log then says `NeedsLogin`, set a new `TS_AUTHKEY`.                                                                                                                                                                         |
| The connection works but is slow (handshakes take about a second)                          | Packets bigger than Railway's network MTU are being lost. Keep `TS_DEBUG_MTU=1236` and don't override it.                                                                                                                                                                            |
| `pairing required` or `disconnected (1008)`                                                | A new device. Run `openclaw devices list`, then `devices approve`.                                                                                                                                                                                                                   |
| `Proxy client attribution is required` (403)                                               | A request reached the Gateway's own loopback port with forwarded or `Tailscale-*` headers, for example from a hand-made Serve route. Only OpenClaw's managed Serve listener accepts them. Use the `https://<machine-name>.<your-tailnet>.ts.net` address. Don't add trusted proxies. |
| `401 Unauthorized` everywhere                                                              | The token is wrong or was rotated, or that client hit the rate limit. Check the token. After ten failures in a minute, a client is locked out for five minutes.                                                                                                                      |

### If Tailscale Is Down

Railway's SSH gateway makes a break-glass fallback. It needs a Railway account on the project and a registered SSH key. Copy the `openclaw` service's instance ID (press ⌘K in the dashboard and choose **Copy Service Instance ID**), then forward the Gateway port:

```sh
ssh -N -L 18789:127.0.0.1:18789 <service-instance-id>@ssh.railway.com
```

Point the app at `ws://127.0.0.1:18789` with the Gateway token. Through the tunnel the Gateway sees a loopback client, so pairing is approved automatically. That's no more access than the tunnel already gave you, since whoever can open it already has a root shell in the container.

> [!NOTE] Versions and updates
> This lesson follows the template as of OpenClaw `2026.11.11` and Tailscale `1.104.7`. The template pins its own OpenClaw version, which can trail the latest release (`2026.12.1` at the time of writing). Upgrades are an image change, so check the template's `documentation/UPGRADING.md` before you update.
