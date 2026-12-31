# Transakční e-maily přes Resend

V Renderu nastav na backendové službě tyto proměnné prostředí:

```env
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxx
RESEND_FROM_EMAIL=InEveryUniverse <noreply@ineveryuniverse.cz>
SYSTEM_MESSAGES_USER_ID=ID_DEDICOVANEHO_SYSTEMOVEHO_UCTU
```

`RESEND_API_KEY` je tajný klíč: nepatří do frontendu, GitHubu ani do chatu.
`RESEND_FROM_EMAIL` musí používat ověřenou doménu `ineveryuniverse.cz`.

## Soukromé systémové zprávy

Aby potvrzení a výsledky hlášení chodily také do PM, vytvoř na webu samostatný
aktivní účet určený výhradně pro systémové zprávy (např. zobrazované jméno
„InEveryUniverse“, uživatelské jméno `ineveryunivers-system`). Do proměnné
`SYSTEM_MESSAGES_USER_ID` vlož jeho číselné ID z databáze. Nepoužívej ID osobního
admin účtu. Pokud tato proměnná není nastavená nebo účet není aktivní, systém
nebude nikoho impersonovat; zůstane funkční interní upozornění a e-mail.

## Co se odesílá

- po registraci uvítací e-mail;
- po přijetí hlášení potvrzovací e-mail;
- při převzetí, vyřešení nebo zamítnutí hlášení informační e-mail;
- stejná potvrzení a změny stavu hlášení se ukládají také jako soukromé zprávy
  z vyhrazeného systémového účtu, pokud je nastaven jeho ID.

E-maily ani systémové PM neobsahují text nahlášené soukromé zprávy. Ověřování
e-mailu při registraci zůstává prozatím vypnuté.
