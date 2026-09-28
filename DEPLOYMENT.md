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

## 4. Tietojen säilytys

- `DATA_RETENTION_MONTHS` (oletus 24) ja `DATA_RETENTION_MODE` (oletus `anonymize`).
- Aja ensin kuivaharjoitus: `POST /api/admin/retention` (admin, oletuksena dryRun).
- Automaattinen yöajo vasta kun yllä on tarkistettu: `ENABLE_RETENTION_CRON=true`.

## 5. Tietokantamuutokset

Tämän muutoksen myötä skeemaan tuli `AuditLog`-taulu ja `anonymizedAt`-kentät:
aja `npm run db:push` (tai migraatio) ennen uuden version käynnistystä.
