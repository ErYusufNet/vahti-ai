# Tuotantoon vienti — tietosuojamuistilista

Muistiinpano ennen tuotantoa. Kohdat eivät ole vielä voimassa, ennen kuin ne on
tehty ja tarkistettu. Julkinen `/tietoturva`-sivu kertoo niistä samalla
"käytössä / suunnitteilla" -jaolla — päivitä sivu, kun jokin kohta valmistuu.

## 1. Palvelinsijainti: EU

- **Tietokanta (PostgreSQL + pgvector)**: EU-alue, esim. Frankfurt (`eu-central-1`)
  tai Tukholma (`eu-north-1`). Suomalaisille klinikoille Tukholma / Helsinki on
  lähin vaihtoehto.
- **Sovellus (Next.js)**: sama EU-alue kuin tietokanta. Vercelissä: Project
  Settings → Functions → Region, esim. `fra1` (Frankfurt) tai `arn1` (Tukholma).
- **Varmuuskopiot ja lokit**: tarkista, että myös ne pysyvät EU:ssa
  (tietokantapalvelun backup-alue, lokipalvelun alue).
- Kirjaa valittu alue ja palveluntarjoaja tähän tiedostoon ja `/tietoturva`-sivulle
  vasta, kun ne on oikeasti otettu käyttöön.

## 2. Salattu tietokantayhteys

- `DATABASE_URL` tuotannossa aina `?sslmode=require` (tai `verify-full`).
- Sovellus lisää `sslmode=require` tuotannossa automaattisesti, jos se puuttuu
  (`lib/prisma.ts`), mutta Prisma CLI (`db push`, `migrate`) ei — kirjoita se URL:iin.

## 3. Alihankkijat (DPA)

Varmista ennen tuotantoa, että tietojenkäsittelysopimus (DPA) on tehty ja
arkistoitu jokaisen kanssa, ja tarkista tietojen siirtoperuste EU:n ulkopuolelle
(esim. SCC / EU–US Data Privacy Framework):

| Alihankkija | Käyttö | DPA |
|---|---|---|
| Anthropic | Claude API (tekstivastaukset) | tarkistettava |
| Twilio | puhelut, SMS | tarkistettava |
| Soniox | puheentunnistus + puhesynteesi | tarkistettava |
| Meta (WhatsApp Business) | WhatsApp-integraatio — vain, jos klinikka ottaa käyttöön | tarkistettava |
| Google (Calendar) | Kalenteri-integraatio — vain, jos klinikka ottaa käyttöön | tarkistettava |
| Resend | sähköposti-integraatio — vain, jos klinikka ottaa käyttöön | tarkistettava |
| OpenAI / Voyage AI | upotukset (embeddings) tiedonhakuun — vain, jos klinikka ottaa käyttöön | tarkistettava |
| Hosting-palveluntarjoaja | sovelluksen ja tietokannan isännöinti — nimi täydennetään, kun palvelu on valittu (ks. kohta 1) | tarkistettava |

_Lista on peräisin `components/marketing/SecurityPage.tsx`:n `SUBPROCESSORS`-vakiosta
(sama data näkyy julkisilla /tietoturva ja /security-sivuilla) — jos toinen muuttuu,
päivitä myös toinen, ettei tietoturvasivun lupaus ja tämä tiedosto eroa toisistaan._

## 4. Tietojen säilytys

- `DATA_RETENTION_MONTHS` (oletus 24) ja `DATA_RETENTION_MODE` (oletus `anonymize`).
- Aja ensin kuivaharjoitus: `POST /api/admin/retention` (admin, oletuksena dryRun).
- Automaattinen yöajo vasta kun yllä on tarkistettu: `ENABLE_RETENTION_CRON=true`.

## 5. Ylläpitäjän pääsy (superadmin)

- Superadmin-rooli annetaan vain tietokannassa:
  `UPDATE "Kullanici" SET rol = 'superadmin' WHERE email = '...';`
- Klinikoiden välinen pääsy vain `lib/admin-access.ts`:n kautta → kirjataan
  `AdminAccessLog`-tauluun; historia: `/fi/admin/access-log`.
- **Suora tietokantapääsy (psql, Prisma Studio, tietokantapalvelun konsoli) ei
  kirjaudu automaattisesti.** Se kirjataan käsin samaan tauluun heti pääsyn jälkeen:

  ```
  node scripts/log-manual-db-access.js --email=<superadmin> --klinik=<id|all> \
    --action="psql: tukipyyntö #123" --reason="..."
  ```

  Käsin kirjatut rivit erottuvat `path = "manual:cli"` -arvolla ja näkyvät
  pääsylokissa merkinnällä "Käsin kirjattu suora tietokantapääsy".
- Tietoturvasivu lupaa lokin hallintatyökalun kautta tapahtuvalle pääsylle ja
  käsin kirjatulle suoralle pääsylle — lupaus pitää vain, jos alla olevat kohdat
  ovat voimassa.

**Ennen tuotantoa:**

- [ ] **Rajaa suora pääsy tuotantokantaan verkkotasolla**: vain tietyt IP-osoitteet,
  bastion-palvelin tai VPN; ei julkista pääsyä tietokantaportiin.
  _Palveluntarjoajakohtaiset vaiheet täydennetään, kun palvelin- ja
  tietokantapalvelu on valittu (ks. kohta 1)._
- [ ] **Tee käsikirjauksesta pakollinen**: jokaisen suoran tuotantokantapääsyn
  jälkeen ajetaan `scripts/log-manual-db-access.js`. Kirjaa sääntö tiimin
  ohjeisiin, ja käy pääsyloki läpi säännöllisesti (esim. kuukausittain)
  verraten tietokantapalvelun omiin yhteyslokeihin, jos palvelu tarjoaa niitä.

## 6. Tietokantamuutokset

Skeemaan on tullut `AuditLog`- ja `AdminAccessLog`-taulut sekä `anonymizedAt`-kentät:
aja `npm run db:push` (tai migraatio) ennen uuden version käynnistystä.

### Prisma-migraatiot (`prisma/migrations/`)

Skeemamuutokset tulevat nyt migraatioina. `0_init` on lähtötaso (skeema ennen
uyum-muutoksia). Jos tietokanta on aiemmin luotu `db push`:lla, merkitse lähtötaso
ajetuksi kerran ja aja loput:

```bash
npx prisma migrate resolve --applied 0_init
npx prisma migrate deploy
```

Uusi tyhjä tietokanta: pelkkä `npx prisma migrate deploy`.
