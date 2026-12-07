# Kauppalista

Jaettu kauppalista, viikon ruoat ja reseptikirja kahdelle. Toimii iPhonessa kotinäytön sovelluksena ilman kirjautumista: kotitalouden salainen linkki (`/k/<avain>`) riittää.

## Mitä sovelluksessa on

- **Lista** – tuotteet kaupan osastojen mukaisessa kulkujärjestyksessä, kassalla hinta-arvio ja viikon budjetti. Kauppatila pitää näytön päällä ja näyttää edistymisen. Poistot voi kumota.
- **Viikko** – päivätyt viikot, ateriat (aamiainen–iltapala), ruokien siirto päivältä toiselle. *Ainekset listalle* näyttää ensin tarkistuslistan: määrät on summattu, kotoa löytyvät jätetty valitsematta.
- **Reseptit** – haku nimellä tai ainesosalla, annosten skaalaus, kokkaustila vaihe kerrallaan, tuonti reseptisivulta (schema.org/Recipe).
- **Kotona** – mitä kaapeista jo löytyy; näitä ei viedä kauppalistalle resepteistä.
- **Asetukset** – budjetti ja kulutus viikoittain, ruokarytmi, kaupat ja osastojärjestys (vedä tai nuolet), vaalea/tumma ulkoasu, varmuuskopio.

Muutokset näkyvät toisella laitteella heti (pitkä kysely). Ilman verkkoa tehdyt muutokset jäävät jonoon ja lähtevät, kun yhteys palaa.

## Tekniikka

- Node 20+, ei npm-riippuvuuksia. Selainpuoli on tavallista JavaScriptiä ilman käännösvaihetta.
- Data: `/home/data/kauppalista/<avain>.json` (App Servicen pysyvä levy). Jokainen muutos kirjoitetaan heti levylle.
- Varmuuskopiot: `backup/<avain>.d0–d6.json` (päivän ensimmäisen muutoksen yhteydessä, 7 kiertävää) ja `backup/<avain>.v1.json` ennen tietomallin päivitystä.
- `public/shared.js` on yhteinen palvelimelle ja selaimelle: tila, muutosoperaatiot, määrien summaus ja skaalaus.

## Ympäristömuuttujat

| Muuttuja | Oletus | Selitys |
|---|---|---|
| `ANTHROPIC_API_KEY` | – | Ottaa käyttöön Claude-toiminnot: ruokaehdotukset, ohjeen kirjoitus, reseptin poiminta tekstistä, hinta-arviot. Kaikki muu toimii ilman. |
| `CLAUDE_MODEL` | `claude-haiku-5-5` | Käytettävä malli. |
| `AI_DAILY_CAP` | `300` | Claude-kutsujen enimmäismäärä vuorokaudessa koko palvelimella. |
| `MAX_HOUSEHOLDS` | `10` | Kuinka monta kotitaloutta palvelimelle voi luoda. |
| `DATA_DIR` | `/home/data/kauppalista` Azuressa, muuten `./data` | Tallennuskansio. |

## Käyttöönotto Azureen

1. Web App: Runtime **Node 22 LTS**, Linux. Deployment Center → GitHub → tämä repo, `main`.
2. Environment variables: lisää halutessasi `ANTHROPIC_API_KEY`.
3. General settings: **Always On = On**.
4. Avaa sivu → Luo kotitalous → Asetukset → Jaa linkki. iPhonessa: Safari → Jaa → Lisää Koti-valikkoon.

## Kehitys

```
npm start        # http://localhost:8080
npm test         # yksikkö- ja palvelintestit
```

Kuvakkeet kootaan Lucidesta: `npm i --no-save lucide-static && node tools/build-icons.js`.

## Lisenssit

- Fontti: [Finlandica](https://github.com/HelsinkiTypeStudio/Finlandica), SIL Open Font License 1.1 (`public/fonts/OFL.txt`).
- Kuvakkeet: [Lucide](https://lucide.dev), ISC-lisenssi.
