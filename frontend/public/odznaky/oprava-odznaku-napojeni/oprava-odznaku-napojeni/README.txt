CILENA OPRAVA NAPOJENI ODZNAKU

Tento balicek meni pouze propojeni udalosti pro odznaky:
- automaticka evidence navstev hlavni sekce a podstranek pri navigaci (jen prihlaseny uzivatel),
- Zapni bednu!: zaznam video_play pri skutecnem spusteni videa ve Filmotece,
- Alex potaha!: comment_created po uspesnem vlozeni komentare, vcetne textu komentare,
- Nechci nic rikat, ale..: questionnaire_completed po uspesnem odeslani dotazniku prihlasenym uzivatelem.

Zachovane propojeni:
- App.jsx vychazi z verze s opravenymi komunitnimi routami.
- Zachovany AccountDragonfly a BadgeAwardToast.
- Nejsou meneny styly, vzhled, konfigurace ostatnich odznaku ani migrace databaze.

Instalace:
1. Zkopiruj frontend/src/* do frontend/src/ projektu a backend/routes/* do backend/routes/.
2. Prepis pouze soubory se stejnou cestou a nazvem.
3. Migrace 066 se znovu nespousti; predpoklada se, ze uz je v Neonu.
4. Spust frontendovy npm run build.
5. Nasad backend a frontend az po uspesnem buildu.

Poznamka k dotaznikum: odznak se priradi pouze prihlasenemu uzivateli. U anonymniho vyplneni bez prihlaseni nelze bez poruseni anonymity priradit osobni odznak.
