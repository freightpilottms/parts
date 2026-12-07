# Parts

Bosanska web aplikacija za evidenciju autodijelova, prilagođena mobitelima i desktopu. Next.js + server API + PostgreSQL. Projekat: `D:\Parts`.

## Pokretanje

`npm install`, zatim `npm run db:setup` i `npm run dev -- --port 3333`. Otvorite http://localhost:3333. Na Windowsu možete pokrenuti `Start-Parts.cmd`.

`.env.local` sadrži privatni `DATABASE_URL` preuzet iz DOARDS konfiguracije. Nemojte ga commitovati ili dijeliti. Setup koristi isključivo privatnu shemu `parts_app`; ne mijenja DOARDS tabele. Setup je ponovljiv i ne resetuje postojeće lozinke.

Pocetni korisnici: Administrator, Adem, Irnes, Alen. Irnes i Alen imaju zasebne početne lozinke iz migracije. Ostali početni računi koriste `1234`. Prva prijava otvara obaveznu promjenu lozinke (najmanje 6 znakova, bez obaveznih posebnih znakova). Dok se lozinka ne promijeni, API dozvoljava samo podatke o vlastitoj prijavi, promjenu lozinke i odjavu. Nakon promjene, pocetna lozinka i prethodne sesije vise ne vrijede. Isto pravilo vazi za novo dodane korisnike.

## Lokalni pregled bez Supabasea

`npm run dev:preview` ili `Start-Local-Preview.cmd` pokreće odvojenu PostgreSQL-kompatibilnu lokalnu bazu u `.parts-preview`. Na vrhu je žuta oznaka. Podaci i promjene lozinki iz tog režima **nisu u Supabaseu** i ne prenose se automatski. Taj režim je zabranjen na Vercelu. Standardni `npm run dev` nikad automatski ne prelazi na lokalnu bazu.

## Pretraga i cijene

1. OEM broj se normalizuje uklanjanjem razmaka i crtica, a prvo se pretražuje indeks u bazi.
2. Internetski rezultat je keširan 24 sata.
3. Uz `GEMINI_API_KEY` koristi se Gemini sa Google Search groundingom. Model se podešava kroz `GEMINI_MODEL` (zadano `gemini-3.8-flash`). Pozivi su isključivo serverski. Kvota i cijena zavise od Google projekta; besplatan rad nije garantovan.
4. Bez AI ključa radi pokušaj besplatne Bing RSS pretrage izvora; ona ne garantuje dostupnost ni prepoznavanje. Ručni unos je uvijek dostupan. Ne izmišljaju se slike, podudaranja ili cijene.
5. AI prijedloge i kompatibilnost treba potvrditi. Prikazuju se izvori, broj ponuda i prosjek odvojeno za EU/BiH i novo/polovno. I jedan oglas ostaje označen kao jedna ponuda, ne pouzdan tržišni prosjek. Ponude u EUR pretvaraju se u KM po 1,95583. Ponovljeni URL-ovi se ne računaju dvaput.
6. Referentna internetska slika nije fotografija korisnikovog artikla i ne prenosi se automatski među njegove fotografije.

## Pravila evidencije

- Svaki primjerak ima vlastiti zapis; isti OEM može pripadati više artikala.
- Objavljen artikal se ne briše: prelazi u prodano uz stvarnu cijenu, uključujući 0 KM. Prodaja je atomska i ne može se izvršiti dvaput.
- Najviše tri fotografije; serverska provjera stvarnog formata, rotacija, uklanjanje metapodataka i WebP optimizacija. Slike se čuvaju privatno u PostgreSQL-u i poslužuju isključivo kroz autentificirani API. Za veći obim preporučuje se migracija slika u privatni object storage.
- Ako objava uspije, a upload djelimično ne uspije, dugme nastavlja preostale fotografije bez dupliranja artikla.
- Vrijednost skladišta je zbir procjena polovnog za dostupne primjerke: koristi se BiH prosjek, a ako nedostaje EU prosjek. Artikli bez procjene nisu vrednovani nulom bez oznake: prikazan je njihov broj.
- Promet je zbir stvarnih prodajnih cijena. Dobit je promet minus ukupna nabavna cijena robe i transport; uključuje i trošak još neprodane robe.
- Aktivnost bilježi korisnika, vrijeme, artikal i cijenu; prikazuje posljednjih 50 zapisa. Svi korisnici su System Admin i mogu mijenjati zajedničku evidenciju.

## Vercel

Koristite postojeći projekat **parts**, ID `prj_EykcrnXzC2eVYtwg4DJCO3jEDuBK`. Nije kreiran novi Vercel projekat niti je aplikacija objavljena.

Pošto je projekat ranije koristio Vite/DOARDS, u Vercelu postavite:

- Framework: **Next.js**.
- Root Directory: folder koji sadrži ovaj `package.json`.
- Build Command: `npm run build`.
- Output Directory: ukloniti stari `dist` override; ostaviti Next.js zadanu vrijednost.
- Install Command: `npm install`; Node.js 24.x.
- `DATABASE_URL`: za navedeni Supabase projekat koristiti IPv4 Transaction Pooler URI iz Supabase Connect ako direktni host nije dostupan. Ne nagađati pooler region. TLS certifikat se provjerava.
- `APP_ORIGIN`: tačan HTTPS origin aplikacije bez završne kose crte, npr. vaša potvrđena Vercel domena.
- Opcionalno `GEMINI_API_KEY`, `GEMINI_MODEL`.
- Ne postavljati `PARTS_LOCAL_PREVIEW` i ne koristiti stare `DOARDS_API_ORIGIN` varijable.

Prije objave pokrenite setup i postavite privatne lozinke svih početnih korisnika na stvarnoj bazi. Bez toga javni prvi login ostaje blokiran. Ne izlažite produkcijski DATABASE_URL nepouzdanim Preview granama.

## Sigurnost i provjera

Privatna shema, opozvani anon/authenticated grants, parametrizovani SQL, scrypt lozinke, slučajni serverski session tokeni čiji se hash čuva u bazi, HttpOnly/SameSite cookies (Secure u produkciji), provjera Origin zaglavlja, ograničenje prijava i pretraga, ograničena i validirana tijela zahtjeva, zaključavanje prodaja i limita fotografija. Nema javnog endpointa za setup ili brisanje artikala.

`npm test` provjerava API tokove sa stvarnim SQL-om u izolovanoj in-memory bazi, bez vanjske mreže. `npm run check` provjerava TypeScript; `npm run build` pravi produkcijski build. Ove provjere nisu zamjena za završni test stvarnog Supabase povezivanja, AI rezultata, mobilne kamere i Vercel okruženja.

## Prijava i instalacija na uredjaj

Nova prijava ostaje zapamcena 30 dana kroz HttpOnly cookie i serversku sesiju. Lozinka se ne pohranjuje u browser storage. Odjava ponistava sesiju; promjena lozinke ponistava prethodne sesije. Stare prijave zadrzavaju svoj raniji rok dok se korisnik ponovo ne prijavi.

Dugme Instaliraj aplikaciju koristi nativnu instalaciju kada je preglednik podrzava. Na iPhone/iPad prikazuje upute za Safari > Share > Add to Home Screen. Manifest ukljucuje 192/512 ikone, maskable ikonu, Apple ikonu i standalone prikaz. Za telefon koristite javni HTTPS domen nakon objave. Service worker cuva samo javne ikonice i offline obavijest; ne cuva API, privatne slike ni inventar. Offline prodaja nije podrzana.

## Izbor AI servisa

- Google: `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.8-flash`.
- OpenAI: `AI_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL=gpt-5-mini`.

Kljucevi su iskljucivo serverski (bez NEXT_PUBLIC_). Nakon Vercel izmjene varijabli uradite Redeploy. GPT koristi Responses API s web-pretragom, najvise tri tool poziva po zahtjevu; stvarna potrosnja zavisi od tokena i web poziva. AI rezultati se kesiraju odvojeno po provajderu/modelu. Podrska je implementirana; poziv uz stvarni kljuc treba provjeriti nakon konfiguracije.

## Lokalna konekcija i nedostupan server

Supabase konekcija koristi priloženi javni Supabase Root 2021 CA certifikat uz provjeru certifikata i imena servera. `DATABASE_CA_CERT` može postaviti drugi pouzdani CA. `sslmode` u URL-u ne isključuje ovu provjeru.

Za lokalni rad pokrenite `Start-Parts.cmd` i ostavite prozor otvoren. Offline stranica znači da server nije dostupan, a ne nužno da nema interneta. Za `localhost:3333` server mora biti pokrenut na istom računaru.

## Skeniranje, ispravke i okvirna vrijednost

Prepoznati naziv i vozilo ostaju sačuvani i kada OEM nije kataloški potvrđen. Korisnik može potvrditi identitet pri unosu ili u detaljima odabrati **Uredi podatke** (naziv, marka/model/godište, broj, kategorija i boja). Administrator, autor ili trenutni korisnik mogu uređivati dostupan artikal; prodani zapisi ostaju nepromjenjivi. Promjena identiteta uklanja zastarjele tržišne rezultate i evidentira prethodne/nove podatke. Naknadna pretraga ne prepisuje korisničke ispravke.

Broj procijenjenih obuhvata i okvirnu vrijednost prema unesenoj prodajnoj cijeni i postojećem rasponu tehnologije fara. Nepotvrđen sken ne preuzima OEM cijene drugih artikala. Kataloški potvrđene ponude i okvirna procjena prikazane su odvojeno. Oznake INT- su interne, nisu fabrički OEM brojevi.

## Filteri, stranice i BiH procjena

Marke/modeli u filterima prikazuju se s velikim prvim slovom i ostalim malim slovima, uz nepromijenjene vrijednosti za filtriranje. Odabrani filter je istaknut. Podržano je 30, 50, 100 ili 200 artikala po stranici te prikaz trenutne i ukupnog broja stranica.

Kolona Prosječna prodajna (KM) koristi pozitivne ostvarene prodaje iz posljednjih 12 mjeseci. Prvo se poredi isti OEM, zatim najmanje tri slična dijela istog tipa, izvedbe i vozila/godišta. Ekstremni iznosi se izostavljaju kad ostaju barem tri uzorka. Prikazuje se broj uzoraka; bez njih stoji Nema uzorka. Tražena cijena nije ostvarena prodaja. Slične prodaje imaju veću težinu u okvirnoj procjeni od tražene cijene.

Dok je aplikacija otvorena i vidljiva, prvi pozadinski posao kreće nakon 15 sekundi, zatim se provjerava jednom u minuti. Obrađuje se jedan artikal, počevši od najstarije provjere; dovršene/neudostupne pretrage ponavljaju se nakon 24 sata, prekinute nakon dvije minute. Zajednički istekivi zapis u bazi sprečava paralelne pozadinske poslove iz više tabova. Interni brojevi i nepotvrđen identitet ne pokreću OEM pretragu. Ručna pretraga za odabrani artikal zaobilazi cache i obrađuje se odmah. Pozadinski posao ne čeka niti blokira prikaz tabele. Za rad bez otvorene aplikacije potreban je zaseban serverski raspored.

Ako nema ostvarenih prodaja, prosječna cijena može prikazati potvrđene BiH oglase istog OEM-a, provjerene unutar 90 dana, uz izričitu oznaku **BiH oglasi** i broj ponuda. To su tražene, a ne ostvarene cijene.

## Brzo prepoznavanje krila i branika

Skeniranje prvo vraća naziv, prijedlog vozila, očitane oznake i poznate reference iz skladišta ili važećeg kataloškog cachea. Poznati broj bez čitljive oznake ostaje prijedlog; korisnik potvrđuje da se radi o istom dijelu i izvedbi. Odabir čuva broj/naziv/vozilo zajedno, a slike i tržišne cijene obrađuju se nakon spremanja. Ponovljena ista fotografija koristi memorijski cache do 10 minuta; istovremena identična očitavanja i kataloški upiti se objedinjuju.

Lijevo/desno se određuje iz perspektive vozača. Unutrašnji pogled, zrcaljena slika ili suprotni LH/RH i geometrijski tragovi ne daju automatski stranu. Krilo ne smije postati zadnji bočni panel ili potkrilo. Prednji/zadnji branik zahtijeva vanjski pogled i najmanje dva različita vidljiva detalja; nosači, vodilice i ojačanja nisu puni branici. Slabo prepoznat model ostaje kandidat, a OEM se ne izmišlja iz samog oblika.

Stvarna preciznost na krilima i branicima mora se potvrditi na označenim fotografijama tih dijelova; automatski regresijski testovi provjeravaju tok i zaštite, ne dokazuju stopostotnu tačnost vizuelnog modela.

## Pregled i rotacija fotografija

Klik na fotografiju otvara veliki pregled s pomicanjem, pinch zoomom i kontrolama za uvećanje. Rotacija lijevo/desno sprema se uz fotografiju i primjenjuje na pregled, minijaturu i preuzimanje; originalni podaci fotografije ostaju sačuvani. Za postojeću bazu pokrenite `scripts/photo-rotation.sql` prije nadogradnje aplikacije (uključeno i u glavnu shemu).

## Okvirna cijena polovnih dijelova

Kolona prosječne prodajne cijene daje prednost ostvarenim prodajama, zatim potvrđenim BiH OEM ponudama. Ako toga nema, prikazuje označen okvirni medijan postojećih BiH oglasa istog broja, sličnih BiH dijelova ili EU oglasa preračunatih u KM. Znak ≈ i oznaka izvora razlikuju orijentir od ostvarenih prodaja. EU iznos nije kalibrirana procjena BiH tržišta. Originalnost referentnih oglasa može biti nepotvrđena. Vlastita unesena cijena nije tržišni uzorak; izračun je ne mijenja.

Proširena AI web-pretraga koristi naziv, vozilo i kategoriju, te provjerava citirane direktne BiH oglase. Uspoređuje stranu, generaciju, izvedbu svjetla, položaj i dostupna godišta. Ako oglas navodi generaciju bez godišta, može služiti samo kao okvirna referenca uz naknadnu provjeru OEM-a/godišta. Jedna ponuda je orijentir, ne tržišni prosjek. Ponude su dostupne u detaljima s direktnim linkovima. Ručno potvrđeni artikli s INT oznakom mogu dobiti slične reference bez predstavljanja interne oznake kao OEM broja.

Referentni uzorci ističu nakon 90 dana. Pozadinska obrada obrađuje jedan artikal po prolazu, dopunjava starije zapise bez proširene pretrage i ponavlja obradu nakon 24 sata; ručna pretraga pokreće osvježenje odmah. Vanjske pretrage imaju vremensko ograničenje, a kvar jednog izvora ne blokira spremanje drugog rezultata. Izmjena identiteta uklanja stare usporedne reference.

## Kartice polovnih cijena u detaljima

Detalji prikazuju samo EU polovno i BiH polovno. EU polovno je aritmetički prosjek do tri najskuplje dostupne polovne ponude nakon konverzije valuta. BiH polovno je najviša lokalna polovna ponuda; ako nema lokalnih, koristi se najviša EU polovna ponuda u KM pomnožena s 1,5. Procijenjena vrijednost u detaljima koristi isti iznos kao BiH polovno. To je korisnički odabrano pravilo za orijentir, ne statistika ostvarenih prodaja. Formula se ne ispisuje u UI-u. Sve pronađene ponude i linkovi ostaju u donjoj listi; kartice novih dijelova i ponovljeni linkovi iz bloka procjene su uklonjeni. Kolona prosječne prodajne u tabeli zadržava odvojeni izračun opisan iznad.

Okvirne cijene u detaljima i tabeli prikazuju se zaokružene na najbližih 10, bez decimala (261,63 → 260). Izvorni iznosi ponuda i unesene prodajne cijene ostaju nepromijenjeni; zaokruživanje se primjenjuje tek nakon izračuna i konverzije valute.

Zajednički razmaci definirani su u app/spacing.css: sekcije 24 px, polja 16 px, oznake 8 px; simetričan padding dijaloga/kartica je 24 px na desktopu i 16 px na mobilnom prikazu. Razmake između blokova kontrolira roditeljski kontejner, uključujući opcionalne tržišne reference i detalje artikla.

## Provjera referentnih slika

Referentne slike se preuzimaju sa stranica proizvoda s tačnim OEM brojem, uključujući sufiks. Slika mora pripadati odgovarajućem Product zapisu; generički og:image prihvaća se samo ako postoji stvarni img element s tom slikom i OEM oznakom. Odbacuju se zaglavlja, banneri, logotipi, /undefined URL-ovi i nečitljive slikovne datoteke. Dodatno se provjeravaju vrsta dijela, suprotna strana i model vozila prema naslovu/opisu proizvoda. To je provjera izvora i metapodataka, ne garancija vizuelnog sadržaja pogrešno označenog oglasa.

Uz novu sliku čuvaju se izvor, OEM i naslov proizvoda. Neprovjereni AI URL-ovi i ranije slike više se ne koriste kao rezervni rezultat neuspjele dopune. Stari zapisi ulaze u jednokratnu pozadinsku ponovnu provjeru, zatim vrijedi redovni interval dopune. Novi cache v12 sprečava ponovno učitavanje starog rezultata pretrage. scripts/repair-reference-images.sql arhivira i uklanja poznate generičke/neispravne reference; korisničke fotografije i cijene ne mijenja.

## Skeniranje s više fotografija

Skeniranje prihvaća 1–3 fotografije istog dijela: cijeli dio izvana, poleđinu i etiketu/utisnuti OEM. Dodavanje slike ne pokreće automatski analizu; korisnik bira obradu jedne ili svih dodanih slika. Thumbnaili su u jednom redu, rezultati i reference ispod. Sve fotografije ulaze u jedan zahtjev za prepoznavanje, s prioritetom marke/modela i naziva. Jasna etiketa dopunjava vanjski pogled, a suprotna strana ne smije preokrenuti zaključak lijevo/desno. Cache obuhvaća cijeli skup fotografija.

Slike se prenose u nacrt i zajedno spremaju uz artikal. Pretraži internet dostupan je u skeneru i nacrtu prije objave: potvrđena OEM oznaka traži pune reference i cijene, a bez oznake koriste se označene slične BiH ponude prema nazivu/vozilu. Internet pretraga sama ne objavljuje artikal niti prepisuje očitani naziv/model. Skupa vizuelna web-usporedba pokreće se samo na zahtjev; automatska početna obrada ostaje usmjerena na identitet. Integracijski testovi provjeravaju više slika i tok, ne garantiraju tačnost vizuelnog prepoznavanja svih dijelova.

## Ujednačeni nazivi

Nazivi farova i štopki koriste redoslijed strana, tehnologija, dio: Lijevi Bixenon far, Desni LED far, Lijeva Matrix LED štopka. Oznake unutrašnja/vanjska se ne prikazuju u nazivima štopki. Vozila koriste Marka Model (postojeća oznaka), godište; važna karoserija ili izvedba ostaje iza razdjelnika. Nepoznati kodovi i završne godine se ne dopunjavaju napamet. Pravila se primjenjuju pri spremanju i uređivanju. scripts/standardize-labels.cjs prikazuje pregled; --apply upisuje promjene u transakciji i čuva prethodne nazive u _label_history. Cijene, fotografije, OEM brojevi i postojeće tržišne reference ostaju sačuvani.
