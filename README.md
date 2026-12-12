# FlowLab

Build text-processing workflows in plain English, inspect the graph, and test each branch with real local models. Publish a fixed version to a local HTTP endpoint and review every result before a client can retrieve it.

**Local pilot** · Node.js 24 · SQLite · Ollama · Vanilla JavaScript

![FlowLab editor showing two agents working in parallel before a writer combines their results](docs/canvas.png)

[Quick start](#quick-start) · [Architecture](#architecture) · [Test and deploy](#verification-and-release) · [Tests](#run-the-tests) · [API and launch checklist](READINESS.md)

## Quick start

Install [Git](https://git-scm.com/), [Node.js 24](https://nodejs.org/en/download) and [Ollama](https://ollama.com/download). Start the Ollama desktop app, or run `ollama serve` in a separate terminal if its service is stopped. FlowLab uses the SQLite module built into Node. The application needs no npm packages, build step, cloud API key, or separate database server.

```sh
git clone https://github.com/prajwal-io/Flowlab.git
cd Flowlab
node --version
ollama pull qwen2.5:1.5b
ollama list
node server.cjs
```

Open [localhost:5173](http://localhost:5173/) and choose **Start building**. Create a local account with a name, email and unique test password of 8–128 characters. Use sample data. There is no email verification or password recovery service.

**First successful run.** Select **Test run** on the example workflow. The Researcher and Analyst receive the same notes. The Writer combines their responses. Open **Messages** to inspect each handoff and **Output** to read the result. Under **Verify → Checks**, resolve any warnings before deployment. Model output varies between runs.

Stop the server with Ctrl+C. Restart it from this directory with `node server.cjs`. For updates, stop the server, back up the data directory, run `git pull --ff-only`, then start it again. Keep the server on loopback. Read the [production requirements](READINESS.md#before-accepting-paying-customers) before considering public hosting.

## Architecture

```mermaid
flowchart TD
    Browser["Browser · builder, canvas, review inbox"] -->|Session cookie| Server["Node HTTP server"]
    Client["Local integration"] -->|Bearer key| Trigger["Trigger API"]
    Trigger --> Release["Version checks and approval policy"]
    Server --> Auth["Account and session checks"]
    Auth --> Planner["Conversational planner"]
    Auth --> Draft["Draft and sandbox routes"]
    Auth --> Release
    Planner --> Graph["Graph schema and validation"]
    Draft --> Graph
    Graph --> Runner["Workflow scheduler"]
    Release -->|Published snapshot| Runner
    Planner --> Ollama["Ollama on loopback"]
    Runner --> Ollama
    Auth --> Store[("SQLite")]
    Draft --> Store
    Release --> Store
    Runner -->|Checkpoints and logs| Store
    Release -->|Approved output only| Trigger
```

| Area | Implementation | Responsibility |
| --- | --- | --- |
| Entry and identity | [home.html](home.html), [home.js](home.js), [accounts.cjs](accounts.cjs), [profile.js](profile.js) | Signup, login, session expiry and logout |
| Visual editor | [index.html](index.html), [app.js](app.js), [canvas.js](canvas.js), [ui.js](ui.js) | Graph state, node settings, connections, undo and layout |
| Conversation | [studio.js](studio.js), [planner.cjs](planner.cjs) | Source attachments, structured model plans, rule-based edits and preview |
| Workflow engine | [graph.js](graph.js), [orchestrator.cjs](orchestrator.cjs) | Shared graph schema, cycle detection, branching, scheduling, agent messages and streaming inference |
| Persistence and HTTP | [server.cjs](server.cjs), [client.js](client.js) | Static assets, owned resources, version conflicts, run polling and checkpoints |
| Release and review | [release.cjs](release.cjs), [verify.js](verify.js) | Test evidence, budget reservations, deployments, request deduplication and decisions |

### How a request moves through FlowLab

1. The browser sends a prompt and graph to `POST /api/plan`. The planner uses a local model or a deterministic edit. A preview stays separate until you apply it.
2. Saving validates the graph and writes the flow with a revision in one transaction. The server rejects stale edits. A sandbox run uses that saved version.
3. The scheduler starts eligible nodes, up to three at a time per run. A condition selects its yes or no edges. Merges wait until each incoming path has finished or been skipped. The browser polls run state for partial text and logs.
4. Deployment checks the current version's evidence. A live request replaces the sample input and notes in a copy of the published graph. Later draft edits leave that version unchanged.
5. A completed live job enters review. A client with the current key can retrieve output only after approval. See the [HTTP examples](READINESS.md#local-client-contract) for submission, polling, key rotation and retries.

### Configuration and data

| Setting | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5173` | HTTP port on 127.0.0.1 |
| `FLOWLAB_DATA` | `data/` beside server.cjs | SQLite directory created at startup. Prefer an absolute path outside the checkout for custom storage. |
| `TEST_PORT` | `5217` | Temporary HTTP server for the two Node integration suites |
| Ollama | `127.0.0.1:11434` | Fixed local model service. Choose the default model in **Ollama local**. |

For example, use `$env:PORT = '5180'` in PowerShell or `export PORT=5180` in a POSIX shell before running the server. To use a different database, set `FLOWLAB_DATA` in the same shell. Launch only one server per database.

SQLite stores accounts and sessions, workspace settings and usage, flows and revisions, runs, releases and jobs. The database contains plaintext workflow content. Back up the entire directory with the server stopped, including any SQLite journal files. To restore, point `FLOWLAB_DATA` at a private copy of the backup and start the server. Keep backups, exports, deployment keys and model weights outside Git.

## Conversational builder

Press Alt+B or open Builder. Pick a starter, review the editable request and send it. Attach a TXT, Markdown, CSV, TSV or JSON file of up to 8,000 characters to work on your own material. The local model can take several seconds to produce a draft. Stop generation with the square button.

Auto chooses a new workflow or an edit. Use the mode menu for explicit control. Click a node to inspect its proposed instructions before applying. You can refine the draft in chat first. New workflows are saved separately. Apply edits the current workflow with undo available. Apply & test also starts execution.

Try these requests one at a time.

- Summarize meeting notes, then list the actions with owners and deadlines.
- Add a reviewer after the last agent to catch errors.
- Change the output to JSON.
- How does this workflow work?
- Route support tickets. If the input contains urgent, write an escalation brief. Otherwise draft a friendly reply.

For local text work only. A draft for an email or external action produces text for review. No external service is contacted. The assistant uses the workspace model when available. Select it under Ollama local. Each agent retains its own model. Deterministic edits such as deleting a named agent or changing the output format are handled directly. Review AI drafts, especially sample inputs and factual claims. The date check flags selected date patterns absent verbatim from the input. It cannot verify facts.

Chat turns are kept in tab session storage per workflow. New chat clears the thread and discards its draft. Unapplied previews are temporary. The source document becomes the input of the saved workflow when applied. Avoid placing secrets in prompts.

## Canvas and execution

1. Run the example workflow. Open Messages to see the text sent along each line. Open Output to see generated text and download the final answer.
2. Click an agent to set instructions, model, temperature, output limit and optional formatting. All incoming messages and the original topic are included. The Researcher works from the material you supply and has no web search tool.
3. In the workflow name menu, select Request router. Run it, then remove the word “Urgent” from the input and rerun. The Yes and No routes lead to different agents. Select an outgoing line to switch its route, or edit the Condition node. A merge waits for every incoming path and ignores skipped paths.
4. Drop an agent onto a connection to insert it. Drag between ports to add a line. Select a line to remove it. Press ? for shortcuts.

Pause holds new steps while active requests finish. Stop cancels active requests. Retry starts a fresh run. A browser refresh reconnects to an active run. A server restart marks unfinished work as interrupted.

## Storage and testing

Workflows autosave to data/flowlab.sqlite, with 50 recent history entries displayed per workflow. Live jobs, revisions and deployment evidence may be retained longer. Inputs, prompts and generated content are stored locally in plaintext. Keep the database private. Workflow JSON exports contain the graph and settings. Run history stays in the database. Older simulator JSON imports use the installed local model and the new role instructions. Recheck custom prompts on imported graphs.

The Node server stores salted scrypt password hashes and hashed session identifiers in SQLite. Sessions use an HttpOnly cookie and expire after seven days. Each account has its own private library and review inbox on this server. This local preview has no verification emails or password reset service.

## Verification and release

1. Start with a small task. Ask the builder to turn supplied support tickets into replies. Review the proposed instructions and example data, then apply the draft.
2. Choose Test run. This uses real local inference. It cannot publish results to a connected client. Inspect Output, Messages and Execution logs.
3. Open Verify → Checks. Review automated input and graph tests. For a router, use Test this input to exercise another branch without changing the draft. Edit the suggested test text as needed. Every yes and no route must run successfully on this version. A missing route, detected date mismatch, incomplete generation or failure blocks release. Inspect the actual text for errors before proceeding.
4. Select Review deployment and Approve & deploy. Save the key once if a local client will connect. Test with sample data first. The deployed graph is fixed at this version. Live text replaces the single input and its notes. Remove sensitive material from prompts and node names before release.
5. Under Live submit text, watch the request, then approve or reject the result. Manual runs stay private. The Verify badge counts pending decisions across workflows. Refresh the Live list to see new requests. Select a request to follow its progress. Failed requests can be retried on the current live version as new manual requests. To retry from an integration, use a new request identifier.
6. Edit your draft without disturbing the deployed graph. Versions shows up to 50 saves. Restore makes a new draft, which must pass the checks again. Taking a deployment offline revokes access immediately. Existing work can finish locally. Redeploying replaces the key and disconnects clients from earlier results.

Under Verify → Budget set the daily output-token allowance for this account. Each run reserves the sum of agent output limits across all branches. Every builder request including a deterministic edit reserves 800. This is a conservative quota. Reservations remain after cancellation or failure. Zero stops model work while allowing zero-cost text paths. The limit resets at UTC midnight. A simple workflow can use one agent and one input. Local compute, electricity, input tokens and billing are outside the quota.

## Model choices

The three models tested on this computer were qwen2.5:1.5b, qwen3:0.6b and smollm2:360m. To install the two optional models on a different machine use the commands below, then refresh the Ollama local menu. Weights are separate from the source archive.

~~~sh
ollama pull qwen3:0.6b
ollama pull smollm2:360m
~~~

Use Qwen 2.5 as the starting builder model. Compare small models on realistic inputs before trusting their output. Installed tags can include models with incompatible chat or structured output capabilities. Replace unavailable models in individual agents. Review the licenses of any model you choose before selling a service.

## Original workspace recovery

Earlier shared flows have no reliable owner. They remain in SQLite with no web access. After creating an account locally, run the following from this directory to see the unassigned count. Only the machine administrator should run this command.

~~~sh
node adopt.cjs
~~~

After backing up the database and confirming that one account owns all old content, use the command below with the exact registered email in lowercase. This assigns all remaining unowned workflows and their history together. It does not change existing private workflows. Reload the app and use Saved workflows.

~~~sh
node adopt.cjs owner@example.test --assign
~~~

## Run the tests

Run the suites individually from the repository root with Ollama running. Pull all three models from the setup and model sections before running the complete suite. The Node suites use separate temporary directories and share a port, so run them sequentially. They make real inference requests and may take longer on slower hardware.

```sh
node verify.cjs
node release.test.cjs
```

- [verify.cjs](verify.cjs) exercises planning, edits, both routes, date warnings, missing models, restart recovery and saved state.
- [release.test.cjs](release.test.cjs) checks other models, branch evidence, cross-account isolation, key rotation, duplicate deliveries, approval, rejection, budgets and revisions.

For the optional [browser test](browser.test.cjs), install Google Chrome and Playwright locally. Leave port 5196 free.

```sh
npm install --no-save --package-lock=false playwright
node browser.test.cjs
```

The browser suite creates an isolated test account, selects Qwen3, adjusts the budget, imports a graph, runs a sandbox and live request, approves the result and restores a version. It prints its temporary directory for screenshots and test data. All suites leave their temporary databases available for diagnosis.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No models listed | Start Ollama, run `ollama list`, then refresh the model menu. Check each agent's assigned tag. |
| Address already in use | Check whether FlowLab is already running, or choose a free port. Use the corresponding URL. |
| Output cut short | Increase the affected agent's output limit or shorten its prompt, then rerun the changed draft. |
| Another tab edited this workflow | Save a copy to preserve your changes, or reload to use the newer revision. |
| Verification blocked | Inspect the failed checks, try a different input for uncovered paths, and repeat the normal test after any draft edit. |
| API returns 401 or 429 | Check the current deployment key, pending review queue, request rate and daily budget. |
| Old shared workflows missing | Follow [original workspace recovery](#original-workspace-recovery) after confirming ownership. |

## Extending FlowLab

For a new node, start with the schema, defaults, parser and validation in `graph.js`. Add the inspector and canvas presentation, then implement execution in `orchestrator.cjs`. Update the planner if the builder should create the node. Add regression tests for invalid input, routing, failure and recovery. Keep side effects outside the sandbox and require separate authorization for any new external action.

Third-party asset notices are in [LICENSES.txt](LICENSES.txt). Model weights are installed separately through Ollama. Review the [engineering audit](READINESS.md) for operational limits and the remaining security, reliability and commercial work.
