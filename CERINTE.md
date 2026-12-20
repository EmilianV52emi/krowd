# PYPA — cerințe și idei

Lista cu ce vreau să se schimbe în aplicație și regulile de păstrat.
Se bifează `[x]` ce e gata.

## Reguli generale (de păstrat mereu)

- Design „Late Set”: night life calm, retro contemporan, simplu și impactant
- Fără neon și fără glow-uri
- Culori: midnight #0E1120, cream #F1E9DA, amber #E9A23B, rose #D98F84, sage #8FBF9F; modul light pe hârtie #F4EEE3
- Fonturi: Instrument Serif (titluri), Hanken Grotesk (text), DM Mono (etichete, coduri)
- Petrecerile apar ca bilete (ticket stubs)
- Cât mai puține pagini: bara de jos — Acasă, Descoperă, ＋ (la mijloc), Prieteni, Profil
- Aplicația în română și engleză (RO + EN)
- Descoperă: toate petrecerile și ieșirile publice din județul tău, ca să-și găsească oameni și cine n-are prieteni
- La petrecerile publice adresa se vede doar după ce intri
- Cont cu email + parolă (creezi cont / intri cu parola); codul pe email doar la „Ai uitat parola?” (după el aplicația cere o parolă nouă)
- Emailurile în stilul PYPA, în RO sau EN după limba aplicației

## Modificări cerute

> Făcute în cod pe 16 oct 2026. Ca să meargă pe server: `npx supabase db push`, `npx supabase functions deploy places` și cheia Google `GOOGLE_PLACES_KEY` (vezi mai jos).

### Ce aduce fiecare (fostul „potluck”)
- [x] Gazda NU mai scrie lista „aduceți aia, aia, aia”
- [x] Gazda creează doar categorii (ex. „Băutură”, „Mâncare”, „Pahare & gheață”)
- [x] Participanții scriu ei ce aduc la fiecare categorie (ex. „vodka, apă minerală, vin”)
- [x] Fiecare vede ce aduc ceilalți, ca să nu se dubleze

### Prieteni și grupuri
- [x] Lista de prieteni pe o pagină separată (nu înghesuită în Profil)
- [x] Grupuri de prieteni, ca playlisturile pe Spotify: creezi un grup („Facultate”, „Liceu”) și adaugi prieteni în el
- [x] Grupurile se folosesc la invitații: alegi grupul și sunt bifați toți din el

### Descoperă = feed ca pe Instagram
- [x] O singură pagină, dai scroll prin „postări”, fără secțiuni separate
- [x] Fiecare postare are un banner mare
- [x] Bannerul se ia automat după local (ex. petrecere la Interbelic → poza Interbelicului) — din 7 dec 2026 din baza de poze PYPA, nu de la Google (vezi mai jos)
- [x] Cine creează petrecerea poate pune ce banner vrea (poză din telefon)
- [x] Pe banner: stânga jos câți vin, dreapta jos ora + prețul biletului
- [x] Preț bilet la crearea petrecerii (gol = gratis)
- [x] (7 dec 2026) Sus, lângă numele celui care a postat: numele petrecerii / localului / „Cine vine?”; dedesubt locurile libere (sau „Merg”) + locul și distanța — ca postările să se despartă clar una de alta
- [x] (7 dec 2026) Buton de share pe fiecare postare: alegi prieteni sau grupuri întregi („Facultate”, „Liceu”) și primesc notificarea „Ana te-a invitat la …” / „Ana te cheamă la …”, care deschide postarea
- [x] Tot din share: „Alte aplicații” — pe telefon WhatsApp / Instagram / Messenger…, pe calculator copiază linkul
- [x] Se trimite doar prietenilor și doar ce pot deschide (petreceri publice, ieșiri pe care le au voie să le vadă); aceeași postare de la aceeași persoană ajunge o dată pe zi, ca să nu fie spam
- [ ] Linkul distribuit deschide aplicația doar dacă e instalată; va merge pentru oricine după ce punem versiunea web online

### Butoane
- [x] Butonul „Ies în oraș” dispare de peste tot — există deja butonul +
- [x] Clopoțelul de notificări deschide un sidebar (panou lateral), nu o pagină nouă

### Setări (rotița din dreapta sus, pe Profil)
- [x] Aspect: luminos / întunecat / ca telefonul
- [x] Limba aplicației (română / engleză / ca telefonul)
- [x] Parolă opțională: o setezi sau o schimbi din Setări și poți intra cu email + parolă (codul pe email merge în continuare)
- [x] Dispozitive conectate: vezi pe ce telefoane/browsere ești logat, deconectezi unul sau pe toate celelalte
- [x] Notificări push pornite/oprite pe telefonul ăsta
- [x] Alegerea designului — pregătit pentru mai multe designuri (deocamdată doar Late Set)
- [x] Design nou „Retro” (16 oct 2026): crem #FDF0D5, negru #1E1E1E, portocaliu #F15A24, galben #FBE135; Space Grotesk bold + Space Mono; contururi negre, colțuri drepte, margini 24, linkuri subliniate; are și variantă întunecată
- [x] Design nou „Minimalist” (16 oct 2026): alb-negru fără culori de accent (#FFFFFF, #F7F7F8, #E5E7EB, #6E6E73, #111111), Inter (titluri subțiri, secțiuni semibold), carduri rotunjite 22, capsule; eticheta de sus într-o capsulă neagră, bara de jos cu etichete mici majuscule (fără chenare), „+” negru plin; are și variantă întunecată
- [ ] Alte designuri pentru cine nu vrea aplicația așa „chill” (le alegem după o previzualizare)

### Poze, muzică, calculator
- [x] La poze: alegi „Fă o poză” sau „Alege din galerie”, apoi o încadrezi (muți, mărești, rotești) cum vrei să se vadă
- [x] Poza de profil se încadrează rotund; bannerul în 4:5, exact cum apare în Descoperă
- [x] Poți alege oricâte genuri de muzică (nu doar 3), în ordinea preferinței
- [x] Pe calculator/laptop aplicația folosește tot ecranul: meniu în stânga, grile la Descoperă/Acasă/Prieteni, două coloane la Profil, Setări și petrecere, logare pe două jumătăți
- Telefonul rămâne prioritar (phone first); formularele rămân pe o coloană

### Descoperă: județ și calendar
- [x] Fără filtrul cu km; se iau toate din județul în care ești (după locație), ex. tot Bucureștiul
- [x] Poți schimba județul (lista cu toate 41 + București, cu căutare) sau reveni la „locația mea”
- [x] Filtru de dată: Oricând / Azi / Weekendul ăsta / calendar cu o zi anume sau o perioadă de la … până la …
- [x] Postări mai mici (bannere pătrate în loc de 4:5), pe calculator până la 5 pe rând
- [x] Bară de căutare: caută după loc, petrecere sau persoană (ex. „interbelic” → vezi cine merge acolo), fără diacritice
- [ ] (bază de date, mai târziu) Căutarea pe județ și pe perioadă direct pe server — acum serverul dă tot ce e la max. 50 km de centrul județului și aplicația filtrează; la județele mari se pot pierde margini

### „Am fost acolo” pe profil
- [x] Pe profil apar petrecerile la care ai fost, ca o grilă de postări Instagram (3 pe rând), cu „+” pentru una nouă
- [x] Poți pune o petrecere doar dacă ai zis „merg” și petrecerea a început deja
- [x] Poți pune poza ta de acolo (cameră sau galerie, încadrată 4:5) și câteva cuvinte; fără poză se folosește bannerul
- [x] Pe pagina petrecerii, după ce începe: „Ai fost aici? → Am fost aici”
- [x] Postarea rămâne chiar dacă gazda șterge petrecerea; o vede oricine îți intră pe profil (mai puțin cei blocați)
- [x] Pe profil: Prieteni imediat sub „Editează profilul”, petrecerile la care am fost la final
- [x] Lista de prieteni o vezi doar tu; ceilalți văd numele, poza, bio, muzica și petrecerile la care ai fost
- [ ] (mai târziu) Bilet valid / verificare că ai fost chiar acolo

### Logare cu parolă
- [x] Pe ecranul de logare: „Intră în cont” cu email + parolă și „Creează cont” cu parolă (min. 8 caractere), cu buton de arătat parola
- [x] Codul pe email doar la „Ai uitat parola?”; după ce intri cu el, aplicația îți cere imediat o parolă nouă
- [x] Dacă serverul cere confirmarea emailului la cont nou, aplicația cere codul primit

### Căutare oameni
- [x] Cauți după nume (ca înainte) sau după @numele_de_utilizator (unic) — ex. @ana_pop găsește exact persoana
- [x] Pe profilul altcuiva, sub „Adaugă prieten”: „Petreceri la care a fost” (nu apare nimic dacă n-a pus niciuna)

### Răspunsul la invitație
- [x] Fără „Poate”: la invitație ai doar „Vin” (în loc de „Răspunde”) și „Nu pot”
- [x] Fără chestionarul de muzică (genuri, „te rog nu”, energie, clasice sau noi) — rămâne doar „Vii cu cineva?”
- [x] În loc de „piesa pe care vrei s-o auzi”: linkuri de pe Spotify / YouTube / YouTube Music (melodii, albume, playlisturi), max. 10 de persoană, cu titlu și copertă
- [x] Pe pagina petrecerii, „Vibe muzical” devine „Muzica serii”: toate linkurile invitaților, se deschid în Spotify / YouTube; gazda poate scoate orice link

### Notificări
- [x] „Cine ce aduce” nu mai umple notificările: un singur rând pe petrecere („Ana, Mihai și încă 2 aduc ceva la …”), apeși și vezi cine ce aduce
- [x] Timpul în română apare „acum 3 min”, nu „-3 m”

### Acasă
- [x] Când ieși în oraș (sau ai zis „Vin și eu” la ieșirea unui prieten), apare ca bilet în „Urmează”, printre petreceri, în ordinea orei — nu mai e secțiune separată

### Ieșiri în oraș: anulare și mutare
- [x] Poți anula ieșirea oricând; toți cei care au zis „Vin și eu” primesc „… a anulat ieșirea la …”
- [x] Poți muta locul și/sau ora o singură dată; cei care vin primesc „… a mutat ieșirea: … · …”
- [x] Cu mai puțin de 5 ore înainte nu se mai poate muta, doar anula (verificat și în baza de date)

### Bara de jos
- [x] Prieteni are tab propriu în bara de jos: Acasă · Descoperă · ＋ · Prieteni · Profil (pe calculator, la fel în meniul din stânga)
- [x] Cererile noi de prietenie apar ca număr pe tabul Prieteni; cardul „Prieteni” a dispărut de pe Profil

### Genurile de muzică pe profil
- [x] Fără bule gri: genurile apar ca un rând de text, după design — Late Set `POP | METAL | LATIN`, Retro `#pop #metal #latin`, Minimalist `POP • METAL • LATIN`

### Arhivă și muzica pentru gazdă
- [x] La 3 ore după ce începe, o petrecere dispare din „Urmează” și ajunge în Arhivă (butonul „Arhivă” de lângă „Urmează”); se deschide la fel ca înainte
- [x] Gazda, la „Muzica serii”: „Pornește pe YouTube” (toate melodiile YouTube într-o coadă), „Copiază melodiile Spotify” (le lipești cu Ctrl+V într-un playlist în Spotify desktop), „Descarcă lista” (fișier .txt cu toate linkurile)
- [ ] (mai târziu, cu cont Spotify/YouTube conectat) Creare automată a playlistului direct în contul gazdei

## Pregătire pentru prezentarea la comisie (7 dec 2026)

### Date demo
- [x] Conturi demo cu poze, prieteni, grupuri, petreceri viitoare și trecute, „Am fost acolo”, „Ce aduce fiecare”, muzica serii, ieșiri, notificări — totul în București
- [x] Un singur buton de reset: `npx supabase db query --linked "select public.demo_reset()"` șterge doar conturile demo și le face din nou, cu datele mutate față de ziua de azi
- [x] Cont pentru prezentare: `demo@pypa.example` / `pypa-demo-2026` (domeniul .example e rezervat, nu pleacă niciun email); conturile reale nu sunt atinse
- [ ] Dacă prezentarea e în alt județ: în Descoperă alegi „București”

### Pozele localurilor, gratuit, din baza PYPA
- [x] Pozele nu se mai iau niciodată de la Google (termenii Google interzic păstrarea lor și costă)
- [x] Tabelul `venues`: fiecare local e căutat o singură dată, răspunsul se păstrează în baza PYPA
- [x] Ordinea: poza din baza PYPA → poză liberă de pe Wikimedia Commons (cu autor și licență, scrise mic pe banner) → posterul în stilul aplicației
- [x] Prima gazdă care pune banner la un local fără poză îi dă poza (se spune clar la încărcare)
- [x] Căutarea de localuri merge și fără cheia Google, gratuit, prin OpenStreetMap (dacă pui cheia, se folosește Google doar pentru căutare)

### Ștergerea contului
- [x] Setări → „Șterge contul”: profilul, petrecerile, postările, prietenii și pozele se șterg definitiv (cerut de Google Play și App Store)
- [x] Butonul arată ca „Deconectare” (mare, roșu, cu coș de gunoi), sub el
- [x] Înainte de ștergere ceri parola (sau un cod pe email, pentru conturile fără parolă), apoi „Îți ștergi contul?” cu Anulează / Șterge definitiv
- [x] Și serverul refuză ștergerea dacă nu te-ai autentificat în ultimele 10 minute (nu se poate ocoli parola)
- [x] Share în alte aplicații: un singur rând („Karaoke la Hanul lui Manuc — mar, 20:00, pe PYPA”), fără linkul pypa:// care apărea tăiat; linkul web se adaugă singur după ce punem `EXPO_PUBLIC_WEB_URL`
- [ ] `npx supabase functions deploy delete-account` (verificarea de pe server)
## Idei pentru mai târziu

- [ ] (urmează)

## Făcut

- [x] Redesign „Late Set” + RO/EN + mai puține pagini + Descoperă (15 oct 2026)
- [x] Email cu cod în stil PYPA + SMTP Gmail funcțional (16 oct 2026)
- [x] „Ce aduce fiecare” cu categorii, prieteni + grupuri, feed Descoperă, notificări în sidebar (16 oct 2026)
- [x] Pagina de Setări: aspect, design, limbă, notificări, parolă, dispozitive (16 oct 2026)
- [x] Cameră + decupare poze, genuri nelimitate, layout de calculator (16 oct 2026)
- [x] Descoperă pe județ + calendar (16 oct 2026)
- [x] „Am fost acolo” pe profil, cu poză (16 oct 2026)

## De făcut pe server (o singură dată)

- [x] Toate migrările urcate pe server (`npx supabase db push`, 16 oct 2026): grupuri, feed, „ce aduce fiecare”, dispozitive, genuri nelimitate, „Am fost acolo” + bucketurile de poze
- [x] Anulare / mutare ieșiri urcată pe server (`20261017000005_outing_changes.sql`)
- [x] „Muzica serii” urcată pe server (`20261017000004_party_tracks.sql`)
- [x] Căutarea după @utilizator urcată pe server (`20261017000003_search_handles.sql`)
- [x] Funcția `places` publicată din nou (spune clar când lipsește cheia Google)
- [ ] (opțional) Cheie Google Maps (Places API New): `npx supabase secrets set GOOGLE_PLACES_KEY=...` — doar pentru o căutare de localuri mai bună; fără ea merge cu OpenStreetMap, iar pozele vin oricum din baza PYPA
- [x] Share în aplicație urcat pe server (verificat 7 dec 2026): `npx supabase db push --remote` (migrarea `20261207000003_share_posts.sql`)
- [x] Pregătirea pentru comisie urcată pe server: `npx supabase db push --remote`, `npx supabase functions deploy places`, `npx supabase functions deploy delete-account`, apoi `npx supabase db query --linked "select public.demo_reset()"`
- [ ] Notificări push pe telefon: Database → Webhooks (activează) → tabel `notifications`, INSERT → funcția `send-push`, cu headerul `x-webhook-secret` + `npx supabase secrets set WEBHOOK_SECRET=...` (clopoțelul din aplicație merge și fără)
- [ ] Development build nou pe telefon (`npx eas-cli@latest build --profile development --platform android`) — pentru cameră, decupare poze, hărți, push
