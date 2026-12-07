# Kauppalista

Jaettu kauppalista ja viikon ruokasuunnitelma kahdelle. Toimii iPhonessa kotinäytön sovelluksena ilman kirjautumista: kotitalouden salainen linkki (`/k/<avain>`) riittää.

- Node 20+, ei npm-riippuvuuksia
- Data: `/home/data/kauppalista/<avain>.json` (App Servicen pysyvä levy)
- Synkka: selain hakee muutokset 3 s välein, offline-muutokset lähtevät kun yhteys palaa

## Käyttöönotto Azureen (sama tapa kuin Aukko)

1. Luo GitHubiin repo `anssi-gi/kauppalista` ja vie nämä tiedostot sinne.
2. Azure Portal → Create Web App: nimi esim. `kauppalista-sei`, Runtime **Node 22 LTS**, Linux, App Service plan **sama kuin etj/Aukko** (ei lisäkustannusta).
3. Web App → Deployment Center → Source: GitHub → valitse repo ja `main`. Azure luo GitHub Actions -workflow'n itse.
4. Web App → Settings → Environment variables:
   - `ANTHROPIC_API_KEY` = Claude API -avain (ruokaehdotukset ja hinta-arviot; ilman sitä sovellus toimii muuten normaalisti)
   - valinnainen `CLAUDE_MODEL` (oletus `claude-haiku-5-5`)
5. Configuration → General settings: **Always On = On** (nopeampi avautuminen).
6. Avaa `https://<nimi>.azurewebsites.net` → Luo uusi kotitalous → Asetukset → Jaa linkki.

## iPhonessa

Avaa linkki Safarissa → Jaa → **Lisää Koti-valikkoon**. Molemmat tekevät tämän omalla linkillään (sama linkki).

## Paikallisesti

```
npm start   # http://localhost:8080
```
