# Úpravy editoru Zápisků z vesmíru

## Co balíček mění

- Text obálky se na veřejné stránce zobrazuje přes celou šířku spodní části obrázku. Při najetí kurzorem se neonové zabarvení plynule mění v duhové paletě.
- V administraci je živý náhled obálky a možnost vybrat JPG, PNG nebo WebP z počítače.
- Po výběru se otevře ořezový rámeček v poměru 1600:520. Obrázek lze uvnitř rámečku posouvat a přibližovat. Tlačítko „Použít ořez a nahrát“ vytvoří skutečný oříznutý WebP a nahraje jej přes existující endpoint `/api/admin/media/upload`.
- Štítky jsou samostatné položky. Potvrzují se Enterem nebo čárkou/středníkem; lze je jednotlivě odstranit. Do API se stále odesílá pole `tags`.
- Do sdíleného `RichTextEditor` přibyl výběr stejných vlastních emoji jako v komentářích (sada 40–87 a 92–109). Protože jde o společný komponent, tlačítko se objeví ve všech místech, která tento editor používají.

## Soubory

- `frontend/pages/ArticlesAdminPage.jsx`
- `frontend/pages/ArticlesAdminPage.css`
- `frontend/pages/NewsletterPage.css`
- `frontend/components/RichTextEditor.jsx`
- `frontend/components/RichTextEditor.css`

## Nasazení

Nahraď uvedené soubory v projektu. Backend ani databázové migrace se touto úpravou nemění. Nahrávání obálky využívá již existující službu `uploadEditorImage` a endpoint pro nahrávání médií. Emoji se načítají z již používané cesty `/emoji/<id>.webp`.

Po nasazení otestuj: vytvoření konceptu, výběr a ořez obrázku, uložení článku, štítky oddělené Enterem i čárkou a vložení emoji v editoru knih i článků.

## Kontroly

Provedena syntaktická kontrola JSX u upraveného článkového editoru a sdíleného RichTextEditor. Kompletní Vite build, upload na produkční server ani test proti živé databázi nebyl proveden.
