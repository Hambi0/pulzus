# Pulzus – saját Fitbit Air nézet

Telefonra tehető webapp a Google Fitbit Air adataihoz. Fülek: Ma, Élő pulzus, Alvás, Fitnesz, Egészség, valamint Részletek és Beállítások.
Az adatok csak a telefonodon tárolódnak. A Google Health app továbbra is kell a háttérben, mert a karkötő rajta keresztül szinkronizál.

Beállítás: kb. 20 perc, egyszer kell megcsinálni.

---

## 1. Feltöltés a GitHub Pages-re (ingyenes tárhely)

1. Regisztrálj a https://github.com oldalon, ha még nincs fiókod.
2. Jobb felül **+** → **New repository**. Név: `pulzus`, láthatóság: **Public**, majd **Create repository**.
3. Kattints az **uploading an existing file** linkre, és húzd be a kicsomagolt mappa összes fájlját (index.html, app.js, app.css, data.js, metrics.js, manifest.json, sw.js, a három ikon). Utána **Commit changes**.
4. A repóban **Settings** → **Pages** → Source: **Deploy from a branch**, Branch: **main**, mappa: **/ (root)** → **Save**.
5. 1–2 perc múlva elérhető lesz itt: `https://FELHASZNALONEV.github.io/pulzus/`

A repóba csak az app kódja kerül, az egészségadataid nem.

## 2. Google Cloud: hozzáférés a saját adataidhoz

1. Nyisd meg: https://console.cloud.google.com. Felül a projektválasztóban **New project**, név: `Pulzus`.
2. **APIs & Services** → **Library** → keresd meg a **Google Health API**-t → **Enable**.
3. **Google Auth Platform** (régebbi nevén OAuth consent screen):
   - **Branding**: App name `Pulzus`, támogatási e-mail: a saját címed.
   - **Audience**: User type **External**, Publishing status **Testing**. A **Test users** résznél add hozzá a saját Gmail-címedet.
   - **Data access** → **Add or remove scopes**: pipáld ki ezt a hármat:
     - `.../auth/googlehealth.activity_and_fitness.readonly`
     - `.../auth/googlehealth.health_metrics_and_measurements.readonly`
     - `.../auth/googlehealth.sleep.readonly`
4. **Clients** → **Create client** → Application type: **Web application**.
   - **Authorized JavaScript origins**: `https://FELHASZNALONEV.github.io` (a végén perjel és `/pulzus` nélkül).
   - **Create**, majd másold ki a **Client ID**-t (`….apps.googleusercontent.com`).

## 3. Az app a telefonon

1. iPhone-on töltsd le az ingyenes **Bluefy** böngészőt az App Store-ból. Az élő pulzushoz erre van szükség, mert a Safari nem tud Bluetooth-eszközhöz kapcsolódni.
2. Nyisd meg Bluefy-ban: `https://FELHASZNALONEV.github.io/pulzus/`
3. Jobb felül a csúszka ikon → **Beállítások** → másold be a Client ID-t → **Bejelentkezés Google-fiókkal**.
4. A Google figyelmeztetni fog, hogy „az alkalmazást nem ellenőrizték”. Ez a saját, tesztüzemben lévő appod, ezért ez rendben van: **Speciális** → **Tovább a Pulzus oldalra** → engedélyezd mindhárom hozzáférést.
5. A Beállításokban add meg a korodat, nemedet, súlyodat és magasságodat. Ezekhez igazodik a zöld, sárga és piros értékelés.
6. Tedd ki a kezdőképernyőre: a Bluefy menüjében **Add to Home Screen**. (Ha nem kell élő pulzus, Safariban is működik: Megosztás → Főképernyőhöz adás.)

## 4. Élő pulzus

1. A Google Health appban: bal felül **Kapcsolatok** → a karkötőd → **Pulzus megosztása** (Share heart rate) → **Kezdés**.
2. Az appban: **Élő** fül → **Csatlakozás a karkötőhöz** → válaszd ki a karkötőt.
3. A mérés addig fut, amíg az app nyitva van, a képernyőt ébren tartja. A folyamatos megosztás jobban meríti a karkötő akkumulátorát.

## Jó tudni

- A Google-bejelentkezés kb. 1 óráig érvényes. Utána a **Frissítés** gomb kér egy gyors újra-bejelentkezést.
- Ha valamelyik adat nem jön le, a Beállítások alján a **Nem sikerült letölteni** rész és a **Diagnosztika** mutatja a Google válaszát. Ezt másold be Claude-nak, és kijavítja.
- A Készenlét pontszámot az app maga számolja (a HRV, a nyugalmi pulzus és az alvás alapján), mert a Google saját pontszáma nem érhető el az API-n keresztül.
- Az értékelések tájékoztató jellegűek, nem helyettesítik az orvosi véleményt.
