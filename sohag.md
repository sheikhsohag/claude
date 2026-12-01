
> bolo to ami ke?

● Ami nishchit kore jani na, tobe ja dekhte pacchi ta theke andaj korte pari:

  - Naam: shombhoboto Sohag. Apnar Windows user folder ar working directory
    (e:\sohag\claude) dutotei ei naam ache. Eta andaj, bhul hote pare.
  - Account: makehub000@gmail.com diye login kora.
  - Kaj: apnar install kora skill gulo dekhe mone hocche apni bug bounty /
    security testing niye kaj koren, shathe API (Postman) ar Shopify-o ache.

  Er baire apnar shomporke amar kache kono tothyo nei; age theke kono memory
  save kora nei. Apni chaile nijer shomporke bolun (naam, ki niye kaj koren,
  kivabe uttor pochondo), ami mone rekhe debo jate porer session-eo kaje lage.

> accha kisu jinish save rakho memory te or session konta te rakhle tume better
  output diba?

● Memory-te rakhle better, karon duto alada jinish:

  - Session: shudhu ei conversation-er moddhe thake. Notun session khulle shob
    bhule jai, abar bolte hobe.
  - Memory: file hishebe save thake, protibar notun session-e load hoy. Tai
    ekbar bolle bar bar bolte hoy na.

  Arekta option ache, CLAUDE.md: kono nirdishto project folder-er niyom (kon
  command chalabo, code style, ki kora nishedh) okhane rakha bhalo. Apnar nijer
  shomporke tothyo ar pochondo memory-te, project-er niyom CLAUDE.md-te.

  Kintu ki save korbo sheta apni ekhono bolen ni, ar ami andaj kora jinish save
  korte chai na. Egulo bolle output shobcheye beshi bhalo hobe:

  1. Naam, ar ki bole dakbo
  2. Bhasha: shob shomoy ei rokom Banglish-e uttor debo, naki Bangla horof /
     English?
  3. Kaj: ki niye kaj koren (bug bounty, Shopify, API, onno kichu) ar experience
     level koto
  4. Uttor-er dhoron: choto ar shoja, naki bistarito bekkha shoho?
  5. Niyom: emon kichu ja ami shob shomoy korbo ba kokhono korbo na

  Jotota ichha bolun, ami shathe shathe save kore debo.

> amar name sohag, r sob somoy amar question er uttor diba. na bola porjon to
  axtra suggestion diba na.

  Recalled 1 memory, wrote 3 memories · 1 failed (ctrl+o to expand)

● Save kore rekhechi, Sohag. Ekhon theke shudhu apnar proshner uttor debo, na
  chaile kono extra suggestion debo na.

> accha akhon node, html, css dia akta gallary web site banai deo. fast multi
  agent use kore druto kore deo

  Ran 1 shell command (ctrl+o to expand)

● Folder khali, Node v20 ache. Duita agent eksathe chalacchi: ekta backend (Node
  server), ekta frontend (HTML/CSS/JS).

● 2 background agents launched (↓ to manage)
   ├ Gallery backend Node server
   └ Gallery frontend HTML CSS JS

● Duita agent ekhon background-e kaj korche: ekta Node server ar sample chobi
  banacche, onnota HTML/CSS/JS frontend. Kaj shesh hole ami nije server chaliye
  ekbar check kore apnake result janabo.

› Message from general-purpose
  The backend is built and every check you listed passed against a live server
  on port 3411; the server is stopped and the test uploads are gone.

  ## Files created
  - `e:\sohag\claude\gallery\package.json`
  - `e:\sohag\claude\gallery\server.js` (CommonJS, only `node:http`, `node:fs`,
  `node:path`)
  - `e:\sohag\claude\gallery\public\images\`: `sunset.svg` (4:3), `desert.svg`
  (4:3), `mountains.svg` (16:9), `city-night.svg` (16:9), `ocean.svg` (3:4),
  `forest.svg` (3:4), `aurora.svg` (1:1), `abstract.svg` (1:1)

  I did not create or touch `public/index.html`, `style.css` or `script.js`.

  ## Verified with curl
  | Check | Result |
  |---|---|
  | `GET /api/images` | 200, 8 samples, newest first, contract shape, e.g.
  `{"name":"abstract.svg","url":"/images/abstract.svg","size":1797,"mtime":17958
  82940060}` |
  | Upload PNG with `X-Filename: test%20pic.png` | 201 `{"image":{"name":"test-p
  ic.png","url":"/images/test-pic.png","size":70,"mtime":...}}`, and it appeared
  in the list |
  | Same name again | 201, `test-pic-1.png` |
  | `X-Filename: ..%2F..%2FEvil%20Name.PNG` | 201, saved as `Evil-Name.png`
  inside `images/` |
  | `.svg` and `.exe` uploads | 400 `{"error":"Unsupported file type. Allowed:
  jpg, jpeg, png, gif, webp, avif."}` |
  | Missing header, bad encoding (`%E0%A4%A.png`), empty body | 400 each, JSON
  error |
  | 11 MB body, with Content-Length and with chunked encoding | 413
  `{"error":"File is too large. Maximum size is 10 MB."}` both times |
  | `GET /..%2f..%2fserver.js`, `/../server.js` (`--path-as-is`),
  `/images/..%5c..%5cserver.js` | 403 `Forbidden` |
  | `DELETE /api/images/..%2f..%2fserver.js` and `..%5cindex.html` | 400
  `{"error":"Invalid image name."}`; `server.js` still present |
  | `DELETE` of a missing image | 404 `{"error":"Image not found."}` |
  | `DELETE` of the three test uploads | 200 `{"ok":true}` each; list back to
  the 8 samples |
  | `GET /api/nope` | 404 JSON |
  | `PUT /api/upload`, `POST /api/images` | 405 JSON |
  | Static `/images/sunset.svg`, `/images/test-pic.png` | 200, `image/svg+xml` /
  `image/png`, with `X-Content-Type-Options: nosniff` |
  | `GET /` | 404 `Not Found` (no `index.html` existed yet) |

  Afterwards the node process was killed and nothing is listening on 3411.

  ## Things the frontend agent should know
  - **Traversal status codes:** static traversal returns 403 plain text, and a
  bad DELETE name returns 400 rather than 404. 404 is reserved for a valid name
  that does not exist.
  - **Sample images can be deleted:** DELETE accepts the same extensions as the
  list, including svg, so the delete button works on the samples. Only upload
  refuses svg.
  - **Uploaded names keep their case:** only the extension is lowercased, so
  `Evil Name.PNG` becomes `Evil-Name.png`.
  - **Caching:** static files are sent with `Cache-Control: no-cache` and
  `Last-Modified`, and the server answers `If-Modified-Since` with 304.

  ## Additions beyond the spec
  - SVG responses carry a `Content-Security-Policy` that forbids script.
  - Windows reserved filenames such as `con.png` get a `file-` prefix, and name
  stems are capped at 100 characters.

  ## Not verified
  - The SVGs were never rendered in a browser, so their appearance is unchecked.
  The server serves them, but I only wrote them by hand.
  - The 500 path was never triggered, and the 304 path was not exercised.
  - One cosmetic quirk: a filename of just `.png` is rejected with the
  "Unsupported file type" message rather than "Filename is empty". It is still a
  400.

● Backend agent-er kaj shesh: Node server ar 8ta sample chobi toiri, ar or nijer
  test-e API (list, upload, delete, size limit, path traversal block) shob pass
  koreche. Frontend agent ekhono kaj korche; ota shesh hole ami puro site
  ekshathe chaliye check korbo.

● Agent "Gallery backend Node server" finished · 3m 8s

› Message from general-purpose
  The gallery frontend is written (three files, all seven features), and the
  existing `server.js` serves it with 200s on port 3422. It has not been opened
  in a browser, so rendering and interactions are unverified.

  ## What I built
  - `e:\sohag\claude\gallery\public\index.html`
  - `e:\sohag\claude\gallery\public\style.css`
  - `e:\sohag\claude\gallery\public\script.js`

  Plain HTML/CSS/vanilla JS, no external assets, `script.js` loaded with
  `defer`, and filenames only ever inserted with `textContent` (cards and toasts
  are cloned from `<template>` elements).

  Choices the spec left open:
  - **Masonry**: CSS columns, 1 column on phones up to 5 at 1600px and wider.
  - **Delete confirmation**: a custom dialog rather than `confirm()`.
  - **Lightbox navigation**: prev/next wrap around, and the buttons are hidden
  when only one image is shown.
  - **Network failure during upload**: the rest of the queue is cancelled with
  one toast instead of one error per file.
  - **Initial load failure**: shows an error state with a "Try again" button, in
  addition to the toast.
  - **Extra**: pressing `/` focuses the search box.

  ## What I verified
  `server.js` already existed, so I started it with `PORT=3422 node server.js`
  and curled it:
  ```
  /           -> 200 text/html; charset=utf-8 11118B
  /style.css  -> 200 text/css; charset=utf-8 22199B
  /script.js  -> 200 text/javascript; charset=utf-8 26479B
  /api/images -> 200 application/json; charset=utf-8 692B
  DELETE /api/images/__nope__.png -> {"error":"Image not found."} [404]
  ```
  - **Server stopped**: my first `kill` only hit the wrapper shell and left
  node.exe listening. I identified it as the process I had started, killed it,
  and `netstat` now shows nothing listening on 3422.
  - **Syntax**: `node --check script.js` passes.
  - **Element cross-check**: all 39 ids the script queries exist in the HTML
  with no duplicates, and all 8 class selectors it uses exist in the templates.
  - **Grep**: no `innerHTML`, inline handlers, inline scripts or external URLs
  in the three files.
  - `server.js`, `package.json` and `images/` were not modified.

  ## What I could not verify
  - **No browser run**: layout, theme toggle, lightbox, focus handling,
  drag-and-drop and "no console errors" are checked by reading the code only.
  - **Upload and successful delete**: not exercised against the server, to avoid
  changing `public/images/`. Only the 404 error shape was confirmed.
  - **Theme flash**: a stored theme that differs from the system setting may
  flash briefly on load, because the theme is applied by the deferred script.

  ## For the backend author
  The sample images in `public/images/` are all `.svg`, and `/api/images` lists
  them. They display fine, but the upload contract (and my client-side
  validation) only allows jpg, jpeg, png, gif, webp and avif, so SVGs cannot be
  uploaded.


  Ran 2 shell commands (ctrl+o to expand)

● Agent "Gallery frontend HTML CSS JS" finished · 5m 27s

  Ran 1 shell command (ctrl+o to expand)

● Background command "Start the gallery server on port 3000" completed (exit
  code 0)

  Searched for 1 pattern, ran 1 shell command (ctrl+o to expand)

● Update(gallery\server.js)
  ⎿  Added 17 lines, removed 2 lines
      376  process.on('uncaughtException', (err) => console.error('Uncaug
           ht exception:', err));
      377  process.on('unhandledRejection', (err) => console.error('Unhan
           dled rejection:', err));
      378 
      379 -server.listen(PORT, () => {                                   
      380 -  console.log(`Gallery running at http://localhost:${PORT}`); 
      379 +// If the port is busy, try the next ones instead of dying sil
          +ently.                                                        
      380 +let port = Number(PORT);                                      
      381 +let attempts = 0;                                             
      382 +server.on('error', (err) => {                                 
      383 +  if (err.code === 'EADDRINUSE' && attempts < 20) {           
      384 +    console.log(`Port ${port} is in use, trying ${port + 1}...
          +`);                                                           
      385 +    attempts += 1;                                            
      386 +    port += 1;                                                
      387 +    server.listen(port);                                      
      388 +    return;                                                   
      389 +  }                                                           
      390 +  console.error('Server failed to start:', err.message);      
      391 +  process.exit(1);                                            
      392  });
      393 +server.on('listening', () => {                                
      394 +  console.log(`Gallery running at http://localhost:${port}`); 
      395 +});                                                           
      396 +server.listen(port);                                          

  Ran 3 shell commands · 1 failed (ctrl+o to expand)

● Server port 3001-e cholche, upload ar delete test pass koreche. Ekhon Chrome-e
  tola screenshot dekhe design check korchi.

  Read 3 files, ran 1 shell command (ctrl+o to expand)

● Gallery website toiri, Sohag, ar ekhon cholche: http://localhost:3001

  Port 3000-e apnar onno ekta app (BIXCEL) already cholche, tai server nije
  theke 3001-e uthe geche. Port busy thakle porer port nibe, emon kore diyechi.

  Ki ki ache
  - Masonry grid-e chobi, phone theke boro screen porjonto responsive
  - Upload (button ba drag-and-drop; jpg, png, gif, webp, avif; max 10 MB) ar
    delete
  - Filename diye search, sort (Newest, Oldest, Name, Largest)
  - Lightbox viewer: prev/next, keyboard arrow, Escape, download
  - Light/dark theme toggle
  - 8ta sample chobi deya ache

  Ki check korechi
  - Shob page ar API 200 dicche; upload (201) ar delete (200) real server-e kaj
    koreche
  - Chrome-e screenshot niye desktop ar phone layout dekhechi, thik ache

  Ki check kora hoy ni: lightbox, theme toggle, search/sort ar drag-and-drop
  browser-e click kore test kora hoy ni, shudhu code pore dekha.

  Pore abar chalate
  cd e:\sohag\claude\gallery
  node server.js
  Kono npm install lagbe na. Chobi thake public/images/ folder-e, server code
  server.js-e.

  Ekta kotha: prothom test-er shomoy bhul kore port 3000-e (apnar BIXCEL app-e)
  koyekta request chole gechilo, ekta upload ar ekta delete shoho. Shob 404
  peyeche, oi app-e kichu bodlay ni.

> terminal open kore run kore deo

  Ran 2 shell commands (ctrl+o to expand)

● Background command "Start the gallery server again" failed with exit code 1

● Notun terminal window ("Gallery Server") khule server chalu kore diyechi. Site
  cholche: http://localhost:3001 (check kore 200 peyechi).

  Age ami je server-ta background-e chaliyechilam sheta bondho kore diyechi,
  ekhon shudhu oi terminal-er ta cholche. Bondho korte chaile oi window-te
  Ctrl+C chapun ba window-ta close kore din.

> claude - r

● claude -r holo terminal-er command, chat-e likhle kaj korbe na. Eta claude
  --resume-er choto rup: chalale apnar purono session-gulor list ashe, okhan
  theke ekta beche niye sei conversation abar shuru kora jay.

  Terminal-e eivabe likhte hobe (- ar r-er majhe space chara):

  claude -r

> claude -r

  Ran 1 shell command (ctrl+o to expand)

● Ei chat box-e claude -r likhle command hishebe chole na, tai ami ekta notun
  terminal window ("Claude Resume") khule e:\sohag\claude folder-e claude -r
  chaliye diyechi. Oi window-te purono session-er list ashar kotha; arrow key
  diye beche Enter chapun.

  Window-ta khuleche eta nishchit, kintu bhitore list thik moto esheche ki na
  ami ekhan theke dekhte pai na.

> claude -r use kore amar ager sohag/ sheikhsohag000@gmail.com account er
  history ante paro na?

  Ran 1 shell command (ctrl+o to expand)
● Kichuta para jay. claude -r account theke history ane na, ei computer-e save
  thaka file theke ane. Tai:

  Ja ashbe: ei computer-e (ei Windows user-e) chalano session, je account-ei
  login thakun na keno. Ekhon apnar computer-e ei session-gulo save ache:

  ┌────────────────────────────────────────────────────┬─────────┬──────────┐
  │                       Folder                       │ Session │  Tarikh  │
  ├────────────────────────────────────────────────────┼─────────┼──────────┤
  │ c:\laragon\www\bixcel-backend                      │ 57      │ 31 Oct – │
  │                                                    │         │  28 Nov  │
  ├────────────────────────────────────────────────────┼─────────┼──────────┤
  │ D:\MakeHub\brokercore                              │ 14      │ 21 – 26  │
  │                                                    │         │ Nov      │
  ├────────────────────────────────────────────────────┼─────────┼──────────┤
  │ e:\sohag\roktosheba-projects                       │ 10      │ 30 Oct – │
  │                                                    │         │  10 Nov  │
  ├────────────────────────────────────────────────────┼─────────┼──────────┤
  │ d:\MakeHub\makehub-frontend-bixcel\bixcel-frontend │ 8       │ 5 – 15   │
  │                                                    │         │ Nov      │
  ├────────────────────────────────────────────────────┼─────────┼──────────┤
  │ D:\MakeHub\bixcel-frontend                         │ 7       │ 1 – 5    │
  │                                                    │         │ Nov      │
  ├────────────────────────────────────────────────────┼─────────┼──────────┤
  │ c:\laragon\www\bixcel-backend-email                │ 6       │ 2 – 26   │
  │                                                    │         │ Nov      │
  ├────────────────────────────────────────────────────┼─────────┼──────────┤
  │ onno 8ta folder                                    │ 1–4     │ Nov      │
  │                                                    │ kore    │          │
  └────────────────────────────────────────────────────┴─────────┴──────────┘

  Egulor kon-ta kon account diye kora, sheta ami alada kore check kori ni.

  claude -r shudhu je folder-e chalaben shei folder-er session dekhay.
  e:\sohag\claude-e matro 2ta ache (kalker ar ajker), tai purono-gulo pete oi
  project-er folder-e giye chalate hobe, jemon:

  cd c:\laragon\www\bixcel-backend
  claude -r

  Ja ashbe na:
  - sheikhsohag000@gmail.com account-er claude.ai website ba app-er chat
    history. Ota oi account-e login korlei shudhu dekha jabe.
  - Onno computer-e kora session.
  - 30 October-er ager session. Tar ager kichu ei computer-e nei.

> bixcel ar sob hisotry ano

  Ran 2 shell commands (ctrl+o to expand)

● BIXCEL-er shob history ekta file-e ene diyechi: bixcel-history.md

  - 85ta session, 641ta prompt, 31 October theke 28 November porjonto, 7ta
    bixcel folder theke (ekta khali session bad diyechi).
  - File-er shurute shob session-er index (tarikh, project, title), tar niche
    proti session-er folder, shomoy, session id ar apnar deya shob prompt.
  - Proti session-er id deya ache, tai oi folder-e giye claude --resume <session
    id> dile shei conversation abar khule.

  Project onujayi bhag:

  ┌───────────────────────────────────────┬─────────┐
  │                Project                │ Session │
  ├───────────────────────────────────────┼─────────┤
  │ bixcel-backend                        │ 56      │
  ├───────────────────────────────────────┼─────────┤
  │ bixcel-frontend (duita folder miliye) │ 15      │
  ├───────────────────────────────────────┼─────────┤
  │ bixcel-backend-email                  │ 6       │
  ├───────────────────────────────────────┼─────────┤
  │ makehub-frontend-bixcel               │ 4       │
  ├───────────────────────────────────────┼─────────┤
  │ bixcel-dealer-others                  │ 3       │
  ├───────────────────────────────────────┼─────────┤
  │ bixcel-landing-fe                     │ 1       │
  └───────────────────────────────────────┴─────────┘

  Duita jinish jene rakhun:
  - File-e shudhu apnar prompt ache, Claude-er uttor nei, ar 400 okkhorer beshi
    lomba prompt kete choto kora. Puro conversation (uttor shoho) mot 137 MB,
    ota resume korlei paben.
  - Prompt-gulo jemon chilo temon-i tola, tai kono prompt-e password ba API key
    paste kore thakle sheta ei file-eo ache.

> ei bar bolo to ami ki ki kaj kore si

  Read 1 file (ctrl+o to expand)

● BIXCEL-er 85ta session-er prompt pore ei chobi-ta pawa jay (31 Oct – 28 Nov).
  Shesh 8ta session-er shudhu title dekhechi, baki shob-er prompt porechi.

  Boro feature

  - Equifax credit report integration (17–25 Nov, shobcheye boro kaj): broker
    application submit korle bixcel-dealer-others service-e enquiry API call,
    HMAC signed webhook diye result ferot, equifax_reports table, PDF S3-te
    rekhe due diligence-e dekhano, settings table-e secret, equifax_active
    on/off switch, pore OXCEL credential diye consumer report-o ana (commercial
    + consumer alada naam-e).
  - Application submit flow bodol (17–18 Nov): Finalise → Preview → Submit
    Application, notun broker declaration text, preview page, admin edit-e alada
    behaviour.
  - Illion bank statement email import (2–3, 18, 26 Nov): bixcel-backend-email
    service-e IMAP theke email pora, subject-er naam + 48 ghontar link diye
    director match, attachment S3/DB-te store, 5 minute schedule + queue, due
    diligence-e holud border-er box-e dekhano, timeout/slow job debug.
  - Redis response cache (31 Oct – 1 Nov): tag/observer diye instant
    invalidation, Monoova ar repayment bad, dev server-e deploy kore
    HIT/response time mapa (2.4s → 0.15s).
  - Loan export/import tool (7, 16 Nov): ekta loan-er shob data export kore
    local-e import, admin login-er pichone, production-e import bondho.
  - Silent login (1–7 Nov): X-Silent-Login-Key diye SMS/email chara login, alada
    lock page, frontend + backend.

  Onno feature ar fix

  - Broker soft delete: restore, notification bondho, slug diye delete, SQL.
  - Guarantor / agreement / repunch: agreement send-er por guarantor add bondho,
    repunch korle abar khola; guarantor na thakle section auto green; send-er
    shomoy PDF dui bar generate bondho.
  - IDKit / IDVerse: Submitted status-ke In progress-er moto dhora, resend-e
    notun record + expiry field, 5 minute timer fix, approved-er por resend
    button.
  - OTP shurokkha: unregistered number-e OTP bondho, signing-er age
    director/guarantor number check.
  - Director id bodol: update-e id change hole shob related table eksathe
    update, na parle rollback.
  - Deal owner: prothom je admin/credit analyst/settlement officer edit kore
    shei deal owner.
  - Direct debit / vehicle agreement dynamic field ar font; "Finance ID" → "Loan
    ID"; helper phone number; required field message.

  Performance

  - Client "site slow" bolar por puro backend + frontend audit, real data diye
    API-wise time mapa, response theke opoyojoniyo field bad, query/index
    optimize, dev vs beta TTFB tulona (11, 15 Nov).
  - Queue ar code optimization report.

  Database, deploy, debug

  - Migration file theke SQL banano (bar bar), migrations table ar ashol
    table-er mismatch thik kora, missing table/column error (deleted_at,
    loan_additional_documents, loan_duplicate_matches, full_name_key).
  - Production bug: malformed UTF-8 queue payload, MySQL 1292 ('oo842'), route
    name duplicate, settle button inactive (is_eligible_for_settled), loan
    repayment/dishonour hishab (BX26080401).
  - Git: commit revert, merge conflict, branch banano/push, .gitignore, 10k file
    change shomossa.
  - Setup: 4ta frontend repo clone, shob project eksathe chalano, local Docker +
    Adminer.

  Onnanno

  - Lead-er jonno report, broker input field-er md file, email trigger kothay
    theke jay tar report, docs folder-e repayment system-er note.

  Eta shudhu BIXCEL-er hishab. Brokercore (14 session), RoktoSeba (10),
  teams-communication, travel-site egulor history ete dhora nei.

> equifax, aws, s3, rds etc

  Searched for 1 pattern (ctrl+o to expand)

● Dhore nicchi apni jante chan ei technology-gulo niye apni BIXCEL-e ki ki kaj
  korechen. History theke ja pawa jay:

  Equifax

  - Broker application submit korle credit enquiry: bixcel-backend →
    bixcel-dealer-others service-er /api/v1/equifax/enquiries API, idempotency
    key shoho.
  - Result ferot ashe HMAC signed webhook-e (/api/webhooks/equifax), replay
    guard ar callback host allow-list shoho.
  - equifax_reports table, settings table-e secret (env-er bodole),
    equifax_active on/off switch.
  - Date of birth users table theke, na pele prothom director theke.
  - Commercial report (Bixcel credential) + consumer report (OXCEL credential),
    sandbox-e test kora, file-er naam-e commercial/consumer alada kora.
  - Report PDF due diligence section-e dekhano, in-credit loan-ke draft-e ferot
    nebar admin API, shob migration-er SQL.

  AWS S3

  - Equifax report PDF DB-te na rekhe S3-te rakha; dealer service save kore,
    backend shudhu file name rakhe.
  - Illion bank statement-er attachment S3-te, bixcel-backend-er moto
    structure-e.
  - Due diligence file signed URL diye frontend-e dekhano (bucket bixcelbackend,
    region ap-southeast-2).
  - Debug: PortableVisibilityConverter not found (S3 flysystem package missing),
    frontend-e S3 file na dekhano.

  AWS RDS (MySQL)

  - Dev (single deployment) ar live (multi-AZ) RDS instance-er database niye
    kaj: bixcel, bixcel-beta, dev-bixcel-net, bixcel-monoova-live.
  - Live/beta DB local-e ene test, dui DB compare, migrations table ar ashol
    table-er mismatch thik kora.
  - Missing table/column error fix (deleted_at, loan_additional_documents,
    loan_duplicate_matches), generated column (full_name_key), RDS connection
    timeout debug.
  - Migration file theke raw SQL baniye deploy.

  Eta RDS bebohar korar kaj; RDS instance toiri ba configure korar kono proman
  history-te nei. EC2, CloudFront ba AWS console-er kaj-o pai ni.

  Server / deploy

  - Ploi diye manage kora server-e SSH kore kaj: config:cache, route:cache,
    queue:restart, deploy script, PM2 diye frontend.
  - Nginx site config dekha, PHP-FPM / OPcache check, curl diye connect/TLS/TTFB
    mepe dev vs beta tulona.
  - Laravel scheduler + queue (Illion fetch 5 minute por por, job timeout
    debug).

  Redis

  - Response cache alada Redis DB-te, tag + observer diye instant invalidation,
    X-Response-Cache: HIT diye jachai (2.4s → 0.15s).

  Onno third-party

  - Illion (bank statement, IMAP email import), IDVerse/IDKit (identity
    verification webhook), Monoova (payment/direct debit), Mailtrap SMTP, Test
    OTP Hub.
  - Docker + Adminer diye local environment.

> ei gula save rakho

  Wrote 3 memories (ctrl+o to expand)

● Memory-te save kore rekhechi, duita bhag-e:

  - Apnar kaj-er obhiggota: Equifax, AWS S3, RDS, Redis, Ploi/Nginx/PM2, Illion,
    IDVerse, Monoova, Docker, ar je feature-gulo baniyechen.
  - BIXCEL project: kon repo kon folder-e, service-gulo, environment
    (local/dev/beta/live), sohag_<feature> branch-er niyom, ar history file-er
    thikana.

  Kono password, token ba secret save kori ni.

  Ekta shimabodhhota: ei memory shudhu e:\sohag\claude folder-er session-e load
  hoy. c:\laragon\www\bixcel-backend-er moto onno folder-e Claude khulle eta
  nije theke ashbe na.