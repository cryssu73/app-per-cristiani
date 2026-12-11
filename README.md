# App per Cristiani — versiunea găzduită (hosted, reală)

Aplicație creștină în limba română, cu **bază de date comună pe server (SQLite)**.
Cristian publică conținutul, iar **toți vizitatorii văd același conținut publicat** —
nu fiecare pe telefonul lui, ca la pagina statică.

> ⚠️ Aceasta este **codul sursă gata de publicat**, nu este încă live pe internet.
> Urmează pașii de mai jos ca să-l pui online (gratuit, în ~15 minute).

## Ce face aplicația

- **Conturi cu email + parolă**, create de utilizatori singuri.
- **Primul cont înregistrat devine administrator** — Cristian trebuie să se înregistreze primul.
- **Identitatea adminului este ascunsă**: membrii nu văd tab-ul Admin și nu văd niciun rol lângă nume.
- **Versetul zilei** (Biblia Cornilescu), **bibliotecă de versete**.
  - **REGULĂ: versetul zilei îl pune DOAR administratorul (Cristian), în fiecare zi**, din panoul Admin → „Versetul zilei" (alege unul din bibliotecă sau scrie unul nou).
  - Vizitatorii / membrii **doar îl citesc** pe pagina principală — nu îl pot schimba sau adăuga (nu există niciun buton sau API public de scriere; serverul refuză cu 403).
  - Dacă adminul nu setează nimic într-o zi, aplicația arată automat următorul verset din rotație.
- **„Aruncă-ți mreaja"** — animație cu lac, barcă și mreajă; la întoarcerea mrejei aduce un verset Cornilescu „pescuit" (listă locală, fără cheie AI externă).
- **Rugăciuni ghidate**, **citirea Bibliei cu progres** (capitole marcate ca citite).
- **Evenimente** publicate de admin.
- **Cerere de rugăciune** — vizitatorul scrie cererea **și motivul**, apare **imediat** în listă, **fără aprobare de admin**, și buton **„M-am rugat”**.
- **Mesaje** — spațiul comunității.
- **Muzică MP3 în aplicație, fără YouTube.**
  - **REGULĂ: muzica o pune DOAR administratorul (Cristian).**
  - Vizitatorii / membrii obișnuiți **doar ascultă** (playerul din tab-ul „Muzică").
  - Ei **nu văd niciun buton de upload** și **nu pot încărca muzică**:
    butonul de upload există doar în tab-ul Admin (ascuns pentru membri),
    iar serverul refuză uploadul de la non-admin cu eroarea 403.
- **Donează** — buton PayPal, link configurabil din panoul Admin.
- **2 secțiuni goale + 2 butoane goale**, configurabile din panoul Admin.
- Format luminos **„dimineață pe lac"**, interfață în română.

## Rulare locală (pe calculatorul tău)

Cerință: Node.js 22 sau mai nou.

```bash
cd app-cristiani-hosted
npm install
cp .env.example .env
# Deschide .env și schimbă JWT_SECRET cu o cheie lungă, aleatorie!
npm start
```

Apoi deschide http://localhost:3000 și **înregistrează-te primul** — acel cont devine administrator.

Test rapid al API-ului:

```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/api/verse-of-the-day
curl http://localhost:3000/api/fish
```

## Publicare gratuită — varianta recomandată: Render

1. Pune codul pe GitHub (creează un repository nou și încarcă tot folderul, **fără** `node_modules/` și `data/*.db`).
2. Intră pe https://render.com → New → Web Service → alege repository-ul.
3. Setări:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Environment:** Node
   - Adaugă variabila de mediu `JWT_SECRET` (un text lung, aleatoriu, ținut secret).
   - Opțional: `PAYPAL_URL` cu linkul tău PayPal.
   - Fișierul `render.yaml` din proiect face deja aceste setări automat (Blueprint).
4. Apasă Deploy. Primești o adresă de forma `https://app-per-cristiani.onrender.com`.
5. Deschide adresa și **înregistrează-te primul** — devii administrator.
6. Dă linkul mai departe vizitatorilor.

**Atenție, limită Render gratuit:** discul gratuit (free) nu este permanent — baza de date SQLite și fișierele MP3 încărcate se pot pierde la repornirea/republicarea serviciului. Pentru date permanente, pe Render adaugă un **Persistent Disk** (plan plătit) sau folosește varianta Railway de mai jos.

## Publicare gratuită — varianta Railway

1. Intră pe https://railway.app → New Project → Deploy from GitHub → alege repository-ul.
2. Railway detectează Node.js automat; comanda de pornire este `npm start`.
3. În tab-ul Variables adaugă `JWT_SECRET` (lung, aleatoriu) și, opțional, `PAYPAL_URL`.
4. Adaugă un **Volume** montat pe `/app/data` și unul pe `/app/uploads`, ca baza de date și melodiile să nu se piardă la republicare.
5. În Settings → Domains apasă Generate Domain și primești adresa publică.
6. Înregistrează-te primul pe adresă — devii administrator.

## Alte variante

- **Vercel + backend separat:** pagina (folderul `public/`) poate sta pe Vercel ca site static, dar API-ul și baza de date trebuie găzduite separat (de exemplu pe Render/Railway), iar în `public/app.js` trebuie schimbată adresa API. De aceea variantele Render/Railway de mai sus sunt mai simple: totul într-un singur loc.
- **Docker:** proiectul are `Dockerfile` (`docker build -t app-cristiani . && docker run -p 3000:3000 -v ./data:/app/data -v ./uploads:/app/uploads app-cristiani`).

## Variabile de mediu

| Variabilă | Obligatorie | Ce face |
|---|---|---|
| `PORT` | nu (implicit 3000) | Portul pe care ascultă serverul |
| `JWT_SECRET` | **da, în producție** | Cheia secretă pentru sesiuni; schimb-o cu una lungă și aleatorie |
| `PAYPAL_URL` | nu | Linkul PayPal inițial (se poate schimba oricând din panoul Admin) |

## Ce trebuie să furnizeze Cristian

1. **Linkul PayPal** (sau îl setează singur din panoul Admin, după prima autentificare).
2. **Fișierele MP3** cu muzica lui — le încarcă singur din panoul Admin → „Încarcă muzică MP3" (câte una pe zi, cum dorește).
3. **Conținutul inițial** (opțional): evenimente și anunțuri — le adaugă din panoul Admin.
4. **Versetul zilei, în fiecare zi** — îl setează din panoul Admin → „Versetul zilei".
5. **Titlurile/conținutul celor 2 secțiuni goale și destinația celor 2 butoane goale** — le completează din panoul Admin când e gata.

## Structura proiectului

```
app-cristiani-hosted/
├── server.js            # Backend Express + SQLite (auth, API, upload MP3)
├── package.json         # Dependențe: express, bcryptjs, jsonwebtoken, multer
├── .env.example         # Model de variabile de mediu
├── render.yaml          # Configurare automată pentru Render
├── Dockerfile           # Imagine Docker
├── README.md            # Acest fișier
├── data/                # Baza de date SQLite (app.db, creată la prima pornire)
├── uploads/             # Fișierele MP3 încărcate de admin
└── public/
    ├── index.html       # Interfața în română
    ├── styles.css       # Formatul „dimineață pe lac"
    └── app.js           # Logica din browser (login, pescuit, player, mesaje)
```

## API (rezumat)

- `POST /api/auth/register` — primul utilizator devine admin
- `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/verse-of-the-day`, `GET /api/verses`, `GET /api/fish`, `GET /api/prayers`
- `GET /api/events`, `GET /api/music`
- `GET/POST /api/messages` (autentificat)
- `GET/POST /api/prayer-requests`, `POST /api/prayer-requests/:id/pray`
- `GET/POST /api/reading` (progresul de citire, per utilizator)
- `GET /api/settings/public` (link PayPal, secțiuni și butoane goale)
- `POST /api/admin/music/upload` — **doar admin** (altfel 403)
- `GET /api/admin/users`, `POST /api/admin/events`, `POST /api/admin/settings`, aprobări cereri etc. — **doar admin**

## Biblia Cornilescu + butonul Distribuie (2026-12-11)

- Tab-ul **Biblia** (și butonul **„📖 Biblia"** de pe Acasă) deschide Biblia
  Cornilescu integrală: 66 de cărți, 1189 de capitole, 31102 versete, cu
  selectoare pentru carte, capitol și verset (versetul ales este evidențiat
  și se sare la el), navigare capitolul anterior/următor și marcarea
  capitolului ca citit (progresul existent, nemodificat).
- Textul stă în `bible/cornilescu.json` (nu în `data/` — volumul Railway de
  pe `/app/data` ar ascunde fișierele din imagine de sub `data/`). Sursa:
  thiagobodruk/bible — `json/ro_vdc.json` („Versiunea Dumitru Cornilescu");
  prima ediție 1921, domeniu public. Copia locală este curățată (diacritice
  moderne ș/ț, spații corectate înainte de punctuație).
- API: `GET /api/bible/books` (lista celor 66 de cărți + nr. de capitole) și
  `GET /api/bible/<carte 1-66>/<capitol>` (versetele numerotate). Public, ca
  `/api/verses`; tab-ul rămâne vizibil doar după autentificare.
- Butonul **„🔗 Distribuie aplicația"** (Acasă) distribuie linkul aplicației:
  pe telefon deschide meniul nativ de distribuire (`navigator.share` —
  WhatsApp, Facebook…), altfel copiază linkul. În tab-ul Biblie, butonul
  **„🔗 Distribuie"** trimite referința curentă (carte, capitol, verset) cu
  tot cu link; linkul de forma `#biblie-<carte>-<capitol>-<verset>` deschide
  direct pasajul respectiv.
