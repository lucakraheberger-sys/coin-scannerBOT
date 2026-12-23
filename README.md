# Coin-Scanner

Scanner für Solana-Memecoins mit Scam-Filtern, Entry-Zone, Verkaufssignalen und Phantom-Link.
Keine Anlageberatung. Totalverlust ist möglich.

## Ins Netz stellen (kostenlos, ca. 10 Minuten)
1. Auf https://github.com ein Konto anlegen.
2. Oben rechts "+" > "New repository". Name z. B. `coin-scanner`, **Public** wählen, "Create repository".
3. Auf der neuen Seite "uploading an existing file" anklicken, `index.html`, `worker.js` und `README.md` hineinziehen, "Commit changes".
4. "Settings" > "Pages". Bei "Branch" `main` und `/ (root)` wählen, "Save".
5. Nach 1–3 Minuten läuft die Seite unter `https://DEINNAME.github.io/coin-scanner/`.

## Handy
Die Seite öffnen, unter "Benachrichtigungen & Handy" auf "Diese Seite in der Phantom-App öffnen" tippen.
Test-Positionen werden pro Browser gespeichert; bleib also bei einem.

## Telegram-Alarme (optional)
1. In Telegram @BotFather öffnen, `/newbot`, Token kopieren.
2. Deinem neuen Bot eine Nachricht schreiben.
3. `https://api.telegram.org/bot<TOKEN>/getUpdates` öffnen und die Zahl bei `"chat":{"id":` kopieren.
4. Beides auf der Seite eintragen und "Testnachricht senden". Das Token niemals in GitHub speichern.

## Wochenbudget
Pro Coin: ab Score 85 30 %, ab 75 20 %, sonst 10 % des Budgets (mindestens 5 €). Neu ab Montag.
Verkaufserlöse werden nicht wieder aufgefüllt. Für echtes Geld den Haken "Testmodus" entfernen.

## Wächter rund um die Uhr (Cloudflare, kostenloser Tarif)
Zuerst Telegram einrichten (oben).
1. Konto auf https://dash.cloudflare.com anlegen.
2. "Workers & Pages" > Worker erstellen ("Hello World"), Name `coin-waechter`, bereitstellen.
3. "Edit code": alles löschen, Inhalt von `worker.js` einfügen, "Deploy".
4. Unter "Storage & Databases" > "KV" einen Speicher `coin` anlegen.
5. Beim Worker unter "Bindings" diesen KV-Speicher mit dem Variablennamen `KV` verbinden.
6. Unter "Settings" > "Variables and Secrets" vier Secrets anlegen:
   - `TG_TOKEN` (Bot-Token)
   - `TG_CHAT` (Chat-ID)
   - `KEY` (selbst gewähltes, langes Passwort)
   - `SITE` (deine Seite, z. B. `https://DEINNAME.github.io/coin-scanner/`)
7. Unter "Triggers" einen Cron Trigger `* * * * *` (jede Minute) hinzufügen.
8. Auf deiner Seite die Worker-Adresse und das Passwort eintragen. Das muss **in der Phantom-App** passieren,
   denn jeder Browser speichert Positionen und Einstellungen getrennt.

## Regeln
Stehen oben in `index.html` und in `worker.js` (Objekt `R`). Beide gleich halten.
