import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { isSecretAvailable } from "../components/secretTime";
import useAdminStatus from "../components/useAdminStatus";
import "./TimedSecretPage.css";

const BEN_TEXT = `Nebyla mi zima. Přestože jsem měl tváře jemně zarudlé a uši schované pod tlustou čepicí, chlad ke mně nepronikal. Ten fakt mě stále ještě překvapoval, zatímco jsem stál uprostřed davu lidí s barevnými šálami kolem krku a uvědomoval si, že se mi dech sráží v obláček páry před očima. Ruce jsem měl zastrčené v kapsách olivové bundy a ovčí vlna mě příjemně hřála za krkem. Musel jsem si ji porozepnout, jak se pod ní hromadilo teplo ze stále houstnoucího davu kolem nás.

Podíval jsem se dolů, na led. Světla reflektorů se odrážela od dokonale bílé naleštěné plochy a oslepovala mě. Přivřel jsem oči. Všechny barvy byly ostré, přes zářivé dresy hráčů, červená a bílá světla reflektorů, modrá a žlutá loga na mantinelech. Přestože jsem nebyl zvyklý na ty vzrušené výkřiky, burácení davu, pískot, hukot, ty vibrace bubnů těsně pod kůží, líbilo se mi to. Bylo to jiné než jemné šumění větru ve větvích, než křupání sněhu pod nohama a tichou ranní mlhu vznášející se nad potokem. Tohle bylo jiné, ten rytmus, jako bijící srdce. Tady bylo všechno obráceně. Ta energie davu. Vzduch, který byl prosycený ledem, potem, dezinfekcí a očekáváním. Napětím, dechberoucím adrenalinem při každém dalším silném úderu bicí pod námi.

Zvedl jsem hlavu, když tabule nad našimi hlavami označující skóre zablikala. Nebyl jsem zarytým fanouškem hokeje. Nikdy jsem nepochopil jeho pravidla. Nikdy je nechtěl pochopit. Vždycky mě zajímalo něco jiného. Fascinovalo něco jiného. Znal jsem ten pocit uvnitř sebe, ten pocit nedočkavosti, když jsem sledoval nadšeně tunel, odkud přijížděli hráči na led, a doufal, že spatřím to známé číslo, jehož známý tvar bych dokázal nakreslit poslepu.

Neodtrhával jsem pohled ani v okamžiku, kdy na mě promluvil blonďák až nápadně podobný tomu, jehož obličej jsem marně vyhlížel. Byl jsem trochu zklamaný, připouštím, když Theo prohlásil, že se z místa poblíž ledu přesuneme do kotle, protože se raději nechá udusat vřeštícím davem, než znovu poslouchat otcovo nekonečné komentáře. Přetočil jsem na něj pohled jen na vteřinu, nerozuměl mu ani slovo, když přešlápl na místě a vesele se cpal klobásou na tácku. Dřív na hokej chodil rád, sám jsem si vybavoval nadšení v jeho tváři, když se díval na led stejně nedočkavě jako já. Teď sem chodil spíš jen z dodržování Winklerovské tradice, ze které se stala spíš neodbytná povinnost. A já se ho snažil chápat. Jeho otrávenost, protáčení očí i nekonečnou salvu nadávek. Možná z výčitek. Hlavně z výčitek. Vyčítal jsem si ten moment, kdy jsem se vyplížil z pokoje. Bylo to několik týdnů a já si i přesto dokázal živě vybavit jeho vůni. Měkkost látky jeho trička, váhu jeho těla na svém, brnění v rtech, které nedočkavě toužily po dalších polibcích. Alexových polibcích.

Zachvěl jsem se, ale zimou to rozhodně nebylo. Přikývl jsem bezmyšlenkovitě na další Theovy stížnosti ohledně bolavých nohou a olízl si suché rty. Cítil jsem, jak se mi zrychluje dech, jak mi stoupá tep. Lidé okolo mě křičeli, skákali nadšením a točili barevnými šálami, ale já slyšel jen tlukot vlastního srdce. To mé oči zůstaly přilepené na led. Číslo 14. Dres na jeho zádech se zavlnil spolu s tím, jak ladně vpadl na led. Vždycky jsem obdivoval, s jakou lehkostí se pohybuje. Jak nabírá na rychlosti, jak jeho tělo funguje s tou samozřejmostí. Lidé křičeli jeho jméno. Chtěl jsem křičet s nimi. Ale věděl jsem, že mlčím. Že namísto toho jen sleduju toho kluka, který vypadal, že se pro to stát na ledě narodil. Každý jeho náklon, každá klička. Způsob, jakým si přehazoval hokejku v rukou, jak jeho tělo pracuje, přesně, tvrdě, nekompromisně. Nekompromisně si razil cestu skrz protihráče a zvedal hokejku vítězně do vzduchu pokaždé, co se vracel se zasaženou brankou. Nestačili mu. Nikdo z nich. Nerozuměl jsem ničemu z toho, co dělal. Ani proč to dělal. Ale věděl jsem, že mě to fascinuje. Dokonale přitahuje.

Byl to chaos. Řev. Dav burácel. Věděl jsem, že minuty odtikávají, a neuvědomoval si ani čas. Ani přestávku, při které si Theo skočil pro pivo do kelímku a hrdě vyprávěl, jak to uhrál i bez občanky. Věděl jsem, že mám oči přišpendlené na led. Věděl jsem, jak je to naivní a hloupé. Ale tohle byly momenty, kdy jsem se mohl dívat. Beze strachu z přistižení. Bez otázek, jak to může vypadat. Mohl jsem se dívat a na malou chvíli měl pocit, že je to v pořádku. Že můžu. Alex nemohl být dál, ale já měl v tu chvíli pocit, že je blíž, než bych si kdy představil. Bylo to hloupé, tak strašně hloupé. Ale já s tím nedokázal bojovat. Ne od chvíle, kdy se do mě ty šedivé oči zaklesly poprvé a já přísahal, že se ve mně cosi pohnulo. To, jak mé srdce bilo splašeněji pokaždé, co byl ve stejné místnosti a hrozilo, že mě prozradí.

Nechtěl jsem se vracet ke vzpomínkám na ten večer. A přesto jsem se k nim uchyloval víc než často. Skóre bylo vyrovnané a minuty dál neúprosně ubíhaly. Finálový zápas sezóny. Tělem mi otřásalo dunění nohou. To napětí, když jsem sledoval, jak si to dres číslo 14 razí mezi protihráči. Jak ladně zdolal obranu a zůstal naprosto volný sám před bránou. A pak ta přesná přihrávka. Dokonalé zasazení do pravého horního rohu. Vítězství. A já bych přísahal, že jsem z té výšky viděl ten ďolíček v pravé tváři, když se jeho rty roztáhly v úsměv, než ho spoluhráči strhli k zemi. Cítil jsem ten samý adrenalin, jaký se zračil ve tváři ostatních. Cítil jsem ten samý nesmělý úsměv ve své tváři, přestože ke mně doléhal otrávený hlas o tom, že se zasranej Winkler zase jen předvádí. Thea nikdy netrápil fakt, že by si za takové prohlášení mohl v tomhle místě vysloužit víc než jen políček.

Stáli jsme před stadionem. Theo seděl na nízké zídce a ignoroval otcovy pohoršené pohledy, zatímco jeho máma se zimou balila do tmavého kabátu a neustále kontrolovala čas na zlatých hodinkách. Stál jsem opřený o chladnou zeď chodby a čekal. Dav odcházející ze stadionu se pomalu rozplýval, ale pořád tu bzučelo napětí, smích, křik. Ve vzduchu byla cítit porážka i triumf. A pak přišli hokejisti. Všichni vycházeli s vlhkými vlasy, v rozepnutých bundách, se zlatými medailemi na krku. A pak se objevil on. Alex. Nikdy jsem si neuvědomoval, jak moc je vysoký, dokud se nezastavil před námi. Nedokázal jsem zastavit ten pohled, kdy mu svaly vystupovaly i pod obyčejným tričkem. Vlasy měl mokré, prameny mu padaly do obličeje a já pocítil tu touhu se jich dotknout. Nasucho jsem polkl a sklouzl pohledem dál. Na krku mu visela zlatá medaile, která se v záři reflektorů leskla. Smál se, když mu jeden ze spoluhráčů nadšeně skočil na záda, až se málem oba skáceli, když ho ostatní poplácávali hrdě po zádech, po ramenou, hulákali jeho jméno a já měl dojem, že se mi podařilo zahlédnout i nadšení v jeho tváři. Uvědomoval jsem si každý detail, každý jeho nádech, způsob, jakým se mu triko lepilo k mokrému tělu.

Na okamžik se jeho oči svezly mým směrem. Srdce mi vynechalo úder. Ale pak jen přejel pohledem přes mě dál, jako by mě sotva zaregistroval. Jeho výraz se změnil. Ztvrdl. Zvážněl. Otočil jsem se a uvědomil jsem si, že se nedívá na mě. Že jeho výraz se střetl s přísným výrazem jeho otce, který si ho přeměřoval a rozhodně neoplýval stejnou euforií jako zbytek týmu. Silné ruce měl založené na hrudi a jeho výraz nesl příslib něčeho, co mělo zruinovat celý večer. Dokud ho blondýna vedle něj nepohladila po paži a on něco procedil mezi zuby.

„Odjíždíme, vrátíme se v pondělí. Alexi, dávej na svého bratra pozor, ať si kouká dodělat úkoly a neopovažuje se dělat nějaké průsery.“ Jediný důvod, proč dnes Theo neprotestoval proti hokeji jako obvykle a i teď bez řečí a vzdychání snášel otcův proslov, byla vidina volného víkendu. Sledoval jsem blonďákovu tvář, ten temný stín, který přešel jeho očima, než jen pokýval a popřál jim šťastnou cestu. Byl hrdinou. Ale já měl pocit, že necítí nic z toho. Než se otočil a oba nás s Theem nenasáčkoval do svého auta a neodvezl domů.

Od té chvíle jsem ho moc neviděl. Jen ho zahlédl opřeného o kuchyňský pult s mobilem v ruce. Možná jsem si spíš jen zakazoval na něj dívat. Bylo to jiné než obvykle. Byl jsem zmatený. Nevěděl jsem, co můžu. Nechtěl se ptát. Nechtěl nic očekávat, protože pravdou bylo, že jsem věděl, co to znamenalo a znamená.

A tak jsem radši vzal herní ovladač a pustil se s Theem do další nesmyslné hry, ve které stejně vyhraje.`;

const ALEX_TEXT = `Dům byl tichý, jen občas ho protnul výbuch smíchu nebo škodolibé hašteření, což neklamně svědčilo o tom, že Theo si svoje ego zase zvedá hraním videoher, na které jeho společník absolutně nestačil. Jindy bych si povzdechl a šel tomu malýmu smradovi natrhnout prdel jen proto, aby se zase zklidnil, ale dneska jsem měl jiné plány. Už pár týdnů jsem navíc společnost těch dvou nevyhledával a mým mladším, otravným bratrem to nebylo. Telefon se rozezněl a ta strohá čtyři písmena na displeji spolehlivě vyvolala znuděné zamračení. Jasně, že mě zase kontroloval. Kolem krku se mi stále houpala zlatá medaile, ale ve světle nepřijatého hovoru se nepříjemně leskla a táhla mě dolů jako olověná vesta. Potlačil jsem touhu mrdnout telefonem o zeď a místo toho stiskl zelené tlačítko. Dávno jsem věděl, že nezvednout to by bylo mnohem horší. Ještě jsem ani nepozdravil a už jsem dostával hromadu pokynů. Nepřekvapovalo mě to.

"Jo tati, protáhnul jsem se, jasně že nechci riskovat žádné zranění." ačkoliv jsem se snažil sypáním popela na hlavu minimalizovat škody, bylo naivní si myslet, že otec nespustí další z mnoha přednášek o tom, že jedno vítězství nic neznamená a zatuhlé svaly jsou největší riziko a riziko si nemůžu dovolit. Chci snad do NHL?! Zatímco jeho proslov pokračoval v nekonečných smyčkách, jejichž zákruty jsem se propletl už tak milionkrát, já přešel celý dům až ke dveřím, odkud se ozýval huronský smích. Když jsem otevřel dveře, dav tísnící se na vydlážděné příjezdové cestě spustil oslavné skandování mého jména. Tátova monotónní série výtek, co vše dělám špatně, se udiveně přerušila a v jeho otázce byl náznak nevěřícnosti i počátečního vzteku. Ušklíbl jsem se a mávnutím ruky pozval lidi do domu, zatímco mi jeden ze spoluhráčů do ruky vrazil pivo.

"Jaká párty? Jsem hotovej. Dávám si ten odlehčenej protein a sleduju sestřih zápasů." loknul jsem si rovnou z lahve a sledoval procházející holky v minisukních. Na ty oslepující úsměvy jsem reagoval jen úšklebkem. "Měl bych zapracovat na backhandu." zatímco jsem mluvil, pravačkou jsem pohladil po zadku jednu z dívek, jejíž jméno jsem si nevybavoval, ale ten pohotové mrknutí mi bylo jasnou odpovědí, že ani nemusím. Ona mě zjevně znala. "Jestli bude na staďáku zítra volno, dám si dvoufázák. Hele budu končit, ještě si chci plány, jo? Tak si to užijte, čau." nečekal jsem na odpověď, nikdy jsme neukončovali hovory nějak familiárně, už pár let jsem spíš hrál sám se sebou takovou soukromou ruskou ruletu, při které jsem vyhrál pouze tehdy, když jsem hovor ukončil jako první a otec už se neobtěžoval mi zavolat znovu, protože jsem našel křehkou hranici, kdy mi řekl vše podstatné, ale přesto jsem ho neurvale utnul první. Vždycky jsem si u toho představoval jeho pusu, která se v nechápavosti otevírá jako leklé rybě. Ta urážka, že někdo zazdil velkého Václava Winklera!

Pro sebe jsem se ušklíbl potěšen svou drzostí a otočil se do domu, kde už dávno někdo připojil stereo a rozlehlou chodbou vyřvával nejnovější remix. Nikdy mě nepřestávalo bavit, jak se z toho tichého, chladného prostoru stal živoucí proud vlnících se těl a touží laciného chlastu, které před návratem rodičů uklidí předražená uklízecí firma. Ale já musel nějak vypnout. Musel jsem vypnout to, co otec tak úspěšně držel v chodu.

A možná proto jsem otráveně mlaskl ve chvíli, kdy se jako velká voda přiřítil prcek a naštvaně hartusil, jak tohle rozhodně řekne našim. Pozvedl jsem obočí. Když se vztekal, ten obličej, který byl tolik podobný mému, se kroutil do zábavné grimasy. Ale jeho proměna moc zábavná nebyla. Nechápal jsem to. Nechápal, kdy se pohled v jeho očích změnil a z obdivu se stala nenávist. Nechápal jsem, Theo, kdy jsi přestal být můj malej brácha. Ale upřímně, neměl jsem náladu to dneska řešit. Tuhé pnutí v ramenou mi připomínalo a tupě pulzující bolest ve spánku mi připomínali, že se potřebuju ožrat.

Ožrat a zapomenout.

"Prcku, ser na to, budeš mít vrásky." unaveně jsem se pousmál, udělal těch pár kroků do kuchyně, zatímco Theo mě s dalším výbuchem vzteku následoval, ale já jen bezelstně pokrčil rameny a do máchajících rukou té malé drama queen vrazil lahev ginu. Dav za Theovo zády se zavlnil a zpoza něj vystoupil drobný blonďák. Ty tmavomodré oči se na mě upřely s tím nepopsatelným odleskem a já se usmál. "Bavte se."

Nechal jsem je tam. Nebylo to poprvé, kdy jsem z jeho blízkosti utíkal. Ty safírové oči mě pronásledovaly a spolu s nimi i vzpomínky, obrazy, pocity, vůně, zvuky. Zrychlující se vrzání gauče, drobné ruce zakrývající jeho pusu, přivřené oči plné čehosi, co jsem nedokázal identifikovat. Vanilka. Jemně slaná chuť jeho kůže. Potřásl jsem hlavou a přitáhl k sobě náhodnou tmavovlásku, která se svíjela do rytmu hudby. Nebránila se. Ovinula mi svůdně ruce kolem krku a nechala mě přitisknout své pozadí do klína. Ačkoliv jsem si od toho moc nesliboval. Přes řvoucí hudbu ke mně doléhal její hlas, v němž se neodvratně spojovalo moje jméno, vítězství a hokej.

Čekal jsem to. Ale stejně mě to z neznámého důvodu instantně nasralo. Napil jsem se piva, líně se usmál a pak jí ústa zavřel těmi svými. Ty kecy jsem nepotřeboval. Ani doteky jejích dlaní, které snad automaticky zamířily k mému rozkroku. Nezastavil jsem ji. Bylo jedno, že jsme se nacházeli uprostřed davu lidí. Bylo jedno, kdo to uvidí. Žádnou z těch myšlenek v mé hlavě to nevyplo. Proudily dál a dál, zatímco její jazyk se mazlil s mým a moje ruce už dávno spočívaly na jejím pevním poprsí.

Možná bych jí vzal nahoru. Odvedl bych jí tam za bujarého veselí svých spoluhráčů, všichni by mě poplácávaly po zádech. V jejich očích bych stoupal. Alex Winkler, král. A přesto jsem ji od sebe jemně odstrčil a vymluvil se na to, že donesu drinky. Lesk v jejích očích byl obyčejná pýcha. Vyhrála trofej. Nic jiného jsem nebyl. Ale těžko jsem se na ni mohl zlobit, když byla jen výplní. Nikdy jsem nepřemýšlel nad budoucností. Ne s těma krásnýma holkama, které mi ochotně lezli do postele a s hraným uražením mě opravovaly, když jsem jim řekl jménem jejich kamarádek. Vždycky to přešly, zapomněly. Vždycky byl důvod, proč pokračovat.

Promnul jsem si spánky. Bolest se stupňovala, poslední měsíce přestávalo fungovat všechno, co dřív zabíralo. Během jsem trávil dlouhé hodiny, abych se vyhnul zírání do stropu a úzkostným atakám, které přicházeli s nekonečnou nocí, ve které mě děsila budoucnost, od které měli všichni všechna ta očekávání. Ode mě. Nebyli tu jen tak. Každý z nich po mě něco chtěl. Cítil jsem se v pasti.

A pak jsem ho uviděl. Theo už dávno chlastal a hlasitě se smál v partičce starších kluků u pska, zatímco on postával nejistě opřený o linku a v ruce tiskl lahev vody jako obranný štít. V tom batikovaném tričku tříštil dojem ultramoderní linky na kusy. Světlé kalhoty s otrhanými nohavicemi mu volně visely z boků a dělaly jeho postavu neforemnou. Neforemnou a roztomilou.

Zhluboka jsem se nadechl. Jen jsem stál a díval se na něj. Párty kolem něj proudila, žila, obklopovala ho a valila se, ale on zůstával na místě jakoby v jiném čase a prostoru. Vedle stála partička holek ve třpytivých šatečkách a s pohledem na něj se zvonivě smála. Zdálo se, že to nevnímá. Zatímco jedna z holek bubnovala do linky krvavě rudými nehty, všiml jsem si, že jeho nehty hrají pastelovými odstíny duhy.

Byl jako zjevení. Ben. Ztělesnění něčeho, na co jsem nedosáhl. Čeho jsem se nesměl dotknout. Jako by vycítil mou přítomnost, jeho tvář se pomalu zvedla a jako v posraný romantický komedii se mi zahleděl rovnou do očí. Nedokázal jsem popsat, co ten pohled znamená. Nejspíš jsem to ani nechápal. Zvláštní něhu, která se zatřpytila kolem panenek a mísila se s oceánovou modří, klidnou, bezbřehou, nekonečnou, ve které se odrážel obdiv. Ušklíbl jsem se.

Zase se na mě tak díval. Bylo něco rozkošného v tom, jak přímočarý ten pohled byl. Zajímalo by mě, jestli si to uvědomoval. Že to vidím. Že to chápu. I když ve skutečnosti jsem tomu nerozuměl. Jen jsem věděl, že takhle se na mě nedívá nikdo z nich. Nikdo z nich mě nedokázal svázat tím pohledem přes celou místnost, aniž by si snad uvědomoval, jak tomu podléhám.

Znovu jsem se ušklíbl. Uvědomil jsem si, že jdu k němu. Nejistě se rozhlédl, jako by to nemohl pochopit. Jenže to ani já ne. Co to sakra dělám?! Zamrkal a jeho prsty se sevřely kolem plastu. Z nějakého důvodu jsem sledoval, jak se obtáčejí kolem láhve a vnímal, jak mi bolestivě tepe v rozkroku. Zatraceně. Prohrábl jsem si vlasy ledabyle rukou, to gesto bylo trochu bezradné, ale nezastavil jsem se. Byl jsem od něj sotva pár centimetrů. Ty tmavé oči se rozšířily, drobná ústa pootevřel a já se zhluboka nadechl v panické touze je políbit.

Kurva.

Jednou rukou jsem se opřel o linku vedle jeho boku a přes něj se natáhl ke skříňkám. Byl to naprosto zbytečný pohyb, při kterém jsem palcem hravě přešel po lemu toho ujetého trička, lehce ho nadzvedl a s bláznivou dětinskostí přejel bříškem prstu po světlé kůži. Polkl jsem. Kurva, kurva! Nešlo to zastavit. Lavina vjemů, proužek světlé kůže, který odhaloval jeho ploché břicho, jas z televize, který se mu odrážel v omámených očích, váha jeho nohou obmotaných kolem mého pasu.

Skříňka zarachotila a já z ní vyndal láhev vody. Najednou jsem se cítil opilý. Opilý a přistižený, šílený, když jsem tohle dělal uprostřed místnosti plné lidí. Jenže jsem se neodtáhl. Nemohl. V hlavě mi šumělo a nic z toho nedávalo smysl. Místnost za mnou jakoby ani neexistovala.

„Přijď za mnou.“ můj těžký hlas proťal to napětí, rty jsem se dotkl jeho ucha. Co jsem to říkal? Uvědomil jsem si, že nijak nevoní. Nebyl to žádný květinový parfém, nic agresivního ani vyzývavého. Benova vůně byla čistá, lehká. Svěží. Prací prášek a vanilka. Cítil jsem teplo jeho těla tak blízko tomu svému, horký dech, který se mi odrážel od krku i trhavé zdvihání jeho hrudníku. Nic neudělal, neřekl, jen tam stál a já si uvědomoval, že jsem vzrušený. Vzrušený a nedočkavý. Hodlal jsem to přičítat chlastu, ale když jsem to konečně vyslovil nahlas, jako by se zrušilo nějaké neviditelné prokletí. Rozbušilo se mi srdce. Prvně za celé ty týdny jsem si připouštěl, že ač se to zdálo sebenaivnější, ta noc ve mně zůstávala. Nevinný pohled, tlumené vzdechy a vůně jeho kůže, když jsem po ní přejížděl nosem a ochutnával ji svým jazykem. Spal jsem s ním. Konečně jsem si to naplno uvědomil. Připustil. Neuběhla ani minuta, párty kolem dál ubíhala svým zběsilým tempem a nikdo si nás nevšímal. Nic se nestalo. A přesto jsem ten pocit uvnitř sebe nedokázal potlačit.

Spal jsem s ním a chtěl jsem zoufale víc.`;

const SECRET_CONFIG = {
  key: {
    title: "BabyBenAlex teprve podruhé",
    narrators: ["Ben", "Alex"],
    chapters: ["Kapitola 1", "Kapitola 2"],
    startMinute: 21 * 60,
    endMinute: 23 * 60,
    hours: "21:00–23:00",
    returnTo: "/books/nezacalo",
    background: "/odznaky/Interakce/chata.webp",
    texts: [BEN_TEXT, ALEX_TEXT],
  },
  brush: {
    title: "Příběh Adriho fialových vlasů",
    narrators: ["David", "Adri"],
    chapters: ["Kapitola 1", "Kapitola 2"],
    startMinute: 22 * 60,
    endMinute: 24 * 60,
    hours: "22:00–00:00",
    returnTo: "/books/nezacalo/chapters",
    background: "/odznaky/Interakce/koupelna.webp",
    texts: [`Skrz pootevřené okýnko auta stoupal k obloze šedý dým. Přiložil jsem cigaretu k ústům a sledoval vchod. Nikdo se neobjevoval už nějakou dobu. Sklopil jsem zrak a podržel cigaretu v ústech. Na parkovišti odlehlé benzínky téměř nesvítila světla, a tak bylo v autě příliš šero. Vyhovovalo mi to. Z černého batohu jsem vytáhl štosy zmuchlaných bankovek a přepočítával je. Tisíc, dva, tři. Na pár z nich dopadly nedopalky z konce rozpálené cigarety. Lehce jsem se pro sebe ušklíbl. Myslím, že jsem nevěřil, že to ten prcek zvládne. Do chvíle než jsem parkoval před neonově ozářeným klubem a sledoval hnědovláska, co se klidným krokem šoural k autu, nevěřil bych, že prodá cokoliv z toho, co obsah batohu skrýval. Ale ten byl téměř prázdný. Povytáhl jsem obočí. Ty limetkově zelené oči, pihy a dětský obličej nejspíš působil příliš důvěřivě. Rozhodně vzbuzoval víc důvěry než dvoumetrové pokérované hovado. Nebo kdokoliv z dalších fetek. Nikdo by ho nepodezříval.

Jeden ze zbývajících bílých sáčků jsem podržel před sebou. Bílý prášek uvnitř vypadal téměř stejně nevinně. Sevřel jsem ho v pěst. Z rádia se ozýval hlasitý rap a hodiny odbíjely třetí ráno. Zabubnoval jsem prsty do volantu. Kdyby mě přistihl fotr, věděl jsem, že by mě nejspíš zabil. Nebo poslal jednosměrnou jízdenkou zpátky do pasťáku. Ne, dík, ten rok mi bohatě stačil. Nikdy nepotřeboval moc. Nezáleželo na tom, co dělám. Pravděpodobně právě vychlastal tři flašky a odpadl v obýváku. Až se vzbudí bude jeho kocovina stejně moje vina. Strčil jsem peníze do kapes a zbytek ruličky svíral v pravé ruce. Znovu jsem pozoroval vchod. Netušil jsem, proč tady čekám. Možná si uvědomil, co udělal, a právě zdrhal záchodovým okýnkem na shnilé benzínce. Asi bych ani nebyl překvapenej. Lidi takový jsou. Co mě ale naopak překvapilo bylo, když se dveře spolujezdce otevřely a na sedadlo ztěžka dopadl hnědovlásek. V ruce místo alkoholu svíral krabičku na které byla ženská s lesknoucím se fialovým mikádem a nápis šeříkový dotek. Povytáhl jsem obočí, ale na nic se neptal. Vůně tabáku přebila sladší. Vždycky všechno přebíjela. Jahody a skořice. Byla otravná. Stejně jako ty štěněčí oči, co se na mě upřely, když jsem nastartoval a zařadil jedničku. Do klína jsem mu hodil stočenou ruličku bankovek.

„Dobrá práce.“ Díval se na ni a nemluvil. Prozradil ho až spodní ret. Kousal si ho tak vehementně, že se na nich objevila tmavá rýha. Neutěšoval jsem ho. Nesliboval vzdušné zámky ani dál neplácal po hlavě jako hodného psa. Nebylo o čem mluvit. Sám si to vybral, ať už se snažil dokázat něco mě, sobě nebo Lukášovi. Tvrdil jsem, že mě ten důvod nezajímá. A nezajímal. Zajímalo mě jen to, proč se zrzek v jeho přítomnosti chová tak, jak se chová. Líbilo se mi, když se ty limetkové oči zvedly a dívaly se na mě. Bylo v nich víc než nejistota, strach nebo obdiv. Něco, co jsem zatím nedokázal rozeznat.

Zastavil jsem až před sedmipatrovou bytovkou. Chvíli jsme v autě seděly mlčky. Žmoulal bankovky stejně tak jako okraj velké mikiny. Důvod, proč jsem se rozhodl vystoupit a jít s ním do setmělého bytu, jsem chvíli sám nechápal. Možná jsem prostě jen oddaloval realitu, do které se musím vrátit, jakmile se vrátím k sobě domů a na chodbě nebudou vonět růže a viset obrázky šťastné rodiny v barevných rámečcích. Na jednu z nich jsem upřel pohled. Hnědovlásek se široce usmíval u barevného stromečku. Všichni na sobě měli stejně infantilní vánoční svetr. Jedna se mi přeci jen vybavila. Já s otcem a mega kaprem. Možná jediná chvíle, kdy byl hrdej a střízlivej. Hm.

V bytě nikdo kromě Adriana nebyl. Prohodil něco o tom, že jeho rodiče mají prodloužený víkend ve wellness a vrací se v pondělí. Byl pátek. Zastavil jsem se v jeho pokoji. Nečekalo na mě nic překvapivého. Žádné úchylné plakáty Lukáše v nadživotní velikosti. Jen pár plaákátů známých kapel. Lístky z koncertů vylepené těsně vedle nich. Skateboardové prkno položené vedle postele která byla chaoticky pokrytá rozházeným oblečení. Obyčejná židle, pracovní stůl a herní počítač. Prázdná krabice od pizzy a dvoubarevné ponožky.

Našel jsem ho v koupelně. Seděl na vaně a díval se střídavě do zrcadla a na fialovou tubu barvy a rukavice před sebou. Vypadal napjatě. Nejistě.

Nakonec jsem tu sophiinu volbu přetrhl trháním já. Rukavice jsem nasazoval se skřípěním. Nepatrně kývnul. Cukl sebou, když studená barva dopadla na jeho krk. Vana i bílé kachličky se zbarvily fialovou. Stejně tak jako jeho vlasy. Neměl jsem tušení, proč to dělám. Proč mu s tím pomáhám. Limetkové oči se na mě dívaly ze zrcadla přimhouřené. Byl lehce opilý. Poznal jsem to podle rozšířených zorniček a nepravidelného dechu. Znovu si kousal spodní ret. Nebyl jsem žádná podělaná sudička z pohádky. Ten pohled byl důvod, proč jsem zůstával.

Důkaz toho, kam až je schopný zajít.

„Rozhodl ses rebelovat? Roztomilé.“ Obešel jsem ho a objevil se před ním. Zaklonil hlavu, aby na mě viděl. Sehnul jsem se a prstem mu setřel jsem barvu z čela. Pak jsem zahodil rukavice do vany. Ani sebou nehnul, když jsem zapnul sprchu a barvu mu smýval z vlasů. Když jsem se prsty dotýkal jeho pokožky. Jeho vlasy byly jemné. Cítil jsem ten pohled, když jsem se sklonil ještě níž. Nezavíral oči. Díval se do mé tváře příliš upřeně. Příliš zarputile. Jeho rty zůstávaly pootevřené, ale zvuk z nich nevycházel.

„Co vlastně chceš, štěně?“

Neměl jsem tušení, co tady dělám.

Ale znal důvod, proč zůstávám.`, `Potahal jsem za cíp trička. Z vlasů mi odkapávala voda, na podlaze zůstávaly fialové kapky a látka se mi lepila na břicho. Vnímal jsem to docela intenzivně. Nebo jsem to možná chtěl vnímat. Jeho prsty mi nešetrně vymývaly barvu. I když v jeho dotecích bylo cosi.. neznámého. Nebylo to příjemné, ale zároveň to nebylo nepříjemné. Nebylo to jako pohlazení od mámi, ani jako Lukášovy prsty, které bavilo mi vlasy cuchat. V tomhle nebylo nic něžného a hravého. Jen intenzivního.
Ostře jsem se nadechl. Byl hrozně blízko. Narušoval můj prostor se sebejistotou, která mě ochromovala. Dělal to od začátku. Myslím, že v tom byl nějaký prvek zastrašování, a upřímně to docela fungovalo, ale taky to bylo trochu..
Vzrušující.
Na hlavě mi přistál ručník a on konečně odstoupil. Chvíli jsem si vlasy sušil, možná dýl, než bylo potřeba, protože jsem si v hlavě sumíroval myšlenky, které stejně nedávaly smysl. Zahodil jsem ručník vedle vany a chvíli upřeně sledoval okraje jeho černých džínů.
Fakt jsem ho vzal k sobě do bytu.
Prázdného bytu.
Tahle pozvánka byla průhlednější, než otřepaná hláška nepustíme si film?
Co jsem to do prdele dělal?!
Váhavě jsem zvedl hlavu a zahleděl se do jeho zamračeného obličeje. Vypadal nasraně. Znovu jsem potahal za tričko a nadechl se. Pak jsem vstal. V mámině šuplíku s kosmetikou jsem vyhrabal jehlu a pak z kapsy vylovil průhledný plastikový sáček. Jeho oči se trochu přimhouřily, když se nechápavě zadíval na tmavý kroužek v něm.
„Propíchneš mi ret?“ kdyby ta situace nebyla tak paralyzující, možná bych se zasmál tomu, jak na moment vypadal zaraženě. Asi čekal jinou pobídku. Cukl mi spodní ret. Jeho oči sklouzly po mém obličeji a mě na moment pohltila nesmyslná vlna tepla. Semkl rty. A já polkl. Proč jsem byl tak nesmyslně nervózní? „Teda jako pod ním. Piercing, chápeš? Chci si tam dát ten kroužek.“ Napadlo mě, co to melu za kokotiny. Ne, Adriane, asi ti to vrazí rovnou do oka! Ačkoliv když mluvíme o Davidovi a jeho labilní povaze..
Udělal ke mně krok a naprosto mě vytrhl z úvah o.. sakra, na co jsem to předtím myslel? Čichové buňky zaplavila vůně kůže a cigaret. V naší spořádané koupelně s vůní Sava a Ayurvedy od Rituals to bylo jako pěst na oko. Moc agresivní. Špinavé. Nepatřičné. Instinktivně jsem tu vůni vsál nosem a zděšeně zamrkal, když mi jehlu vytrhl z ruky. Neřekl ani slovo, jen vytáhl zapalovač a znuděně strčil hrot přímo do plamene. Polkl jsem. Ok, ok, ok, ok… Promnul jsem pytlíček s kroužkem mezi prsty. Minulej tejden jsem se s mámou šíleně pohádal, když prohlásila, že kroužkovat se mají jen krávy a piercing striktně zakázala. Prodavačka v tom zlatnictví se tvářila stejně nekompromisně, když jsem se ji s nevinným úsměvem snažil přesvědčit, že máma o tom samozřejmě ví a souhlasí, jen dneska nemohla. Prodat mi ho ale musela, na to evidentně protokol neexistoval. Asi pochopila, co plánuju udělat, protože ještě ve dveřích na mě zakřičela, ať si to proboha dobře vydezinfikuju. Ani Lukáš se netvářil nadšeně. Vytáhl obočí, nakrabatil čelo a s nechápavým výrazem se zeptal, jestli jsem úplnej retard.
Tak dík moc.
Černovlásek chvíli sledoval rozžhavenou špičku a pak se na mě znovu podíval. Jeho tvář zůstávala bez emocí, ale v jeho očích se zablesklo. Možná jsem si to jen vyhaluzil, ale zdál se mi.. pobavený. Naklonil hlavu na stranu a maličko nadzvedl pravý koutek. Ten sráč, v tom výrazu to bylo jasně patrný! Vyzýval mě. Nemusel říct ani slovo, doslova z něj čišelo, že se z tý podělaný vařící ostrý jehly podělám a couvnu.
Což jsem zvažoval, buďme upřímní! Protože jeho výraz byl totálně sadistickej. Věděl jsem, že on nezaváhá. Jenže ten jeho pohled. Chvíle, kdy koutek znovu cukl a na maličkou chvíli se objevil děsně sexy pokřivenej úšklebek. Na rtech mě pálil ten pitomej výraz, kterým mě nejspíš nově pokřtil.
Štěně.
Máma řekla, že až budu dospělej, můžu si dělat, co chci, ale teď budu poslouchat.
Lukáš prohlásil, že jenom blázen by si jehlou propíchl pusu a mám se na to vysrat.
Ale tmavé oči mě jen zvědavě sledovaly, zatímco tmavovlásek mlčel.
Polkl jsem. A zaklonil hlavu.
„Tady.“ Ukazováčkem jsem se dotkl levé strany spodního rtu. Hlas se mi trochu třásl. Asi i ten ret. Ale očima jsem neuhnul. David mě chvíli sledoval, možná mi vážně dával čas sebrat se a zdrhnout, ale nakonec pokrčil trochu otráveně rameny a sklonil se. Jeho dech se mi odrazil od tváře. Tmavé vlasy mě zašimraly na čele. A skrze vůni cigaret a kůže se prodrala jeho kolínská. Překvapivě čistá. Něco svěžího. Vnímal jsem vždycky ty agresivní podtóny, ale tahle vůně mě zarazila. Naklonil jsem hlavu trochu blíž, nadechl se a pak jsem němě vykřikl a zaryl prsty do okraje vany, když mi pusou vystřelila šílená bolest a já instinktivně zakopal nohama. Černovlásek se ani nehnul. Díval se, zatímco já na bradě vnímal řinoucí se krev.
Kurva, kurva! To byl blbej nápad!
Zpražil mě pohledem, tak jsem se přestal zmítat, ale nohama jsem po podlaze dupat nepřestal. Asi jsem mohl rebelovat něčím méně.. destruktivním. Pohled na zakrvácenou jehlu na umyvadle mě vyděsil. Jenže on nečekal, sebral mi z ruky sáček, vytáhl černý kroužek a znovu se dotýkal mé tváře. Mojí pusy. Prsty mi upevňoval zavírání uvnitř. Bolelo to. Jeho doteky nebyly opatrné ani něžné. A přesto..
Zlostně jsem vzdychl, když mi došlo, že si nemůžu skousnout spodní ret. Pustil jsem okraje vany a děsně nenápadně je složil do klína. Na tmavých džínech se rýsoval jasnej stan.
Trapas.
Nechtěl jsem analyzovat, proč mi v něm hučí jak v tunelu, zatímco mi ten sadista spokojeně špikoval pusu jak špíz. Ale moje tělo na to prostě reagovalo. Na bolest. Na tvrdé doteky. Na jeho pohled, který jsem nedokázal rozklíčovat. Palčivě jsem si uvědomoval, že můj strach se míchá se vzrušením. Očekáváním. Oba jsme věděli, že proto jsem ho do prázdného bytu nevzal.
Jenže už zase jsem tam jenom seděl a nevěděl, co s rukama. Pustil mě, bradu mi otřel toaleťákem a odstoupil, jakoby se chtěl pokochat svým veledílem, jenže já věděl, že můj piercing je mu u prdele. Věděl, co se mi odehrává v hlavě. Vnímal napětí, které jsem nedokázal potlačit. A nechal mě v tom. Vrazil ruce do kapes a prostě jen čekal, co udělám. Věděl jsem, že to ví.
Věděl, že ho chci.
Že nakonec přijdu sám..
Neřekl mi to tenkrát?
Odevzdaně jsem si povzdechl, protože jsem neměl sílu mu odporovat. Hádat se, že to tak není. Protože i když jsem tam teď seděl, snažil se myslet na Lukáše a důvody, proč z toho vycouvat, necítil jsem se provinile. Něco v tom bylo příliš lákavé. Nebezpečné. Nepředvídatelné. Adrenalin nevyprchával. Srdce mi bušilo jako hrom. Z kohoutku kapala voda a odtikávala čas. Už tak se mi zdálo, že je až moc trpělivý. Ve rtu mi tupě pulzovalo. A vlhké kapky mi stékaly po zádech.
Vystřelil jsem do stoje s takovou rychlostí, že i jemu na okamžik vyletělo pobaveně obočí nahoru. Zastavil jsem se a promnul si okraj tričko, zuby jsem potáhl za spodek pusy, ale narazil jsem zuby do kovového předmětu a sykl bolestí.
Sakra.
David se tiše uchechtl. A já se nasraně zamračil. Blbeček! Kretén! Samolibej sráč! Nepřirozeně dlouhým krokem jsem se dostal až k němu, pořád se na mě díval stylem, že to rozhodně neudělám, ale možná právě to mě nakoplo tak prudce, až jsem levačkou čapnul okraj jeho trička a přitáhl ho k sobě. Trochu neohrabaně jsem do něj narazil a přitiskl rty na ty jeho. Podvědomě jsem vnímal, jak se roztáhly do úšklebku. Ještě před minutou jsem si byl jistý, že když to udělám, vyhraju, ale začínalo mi docházet, že tohle celou dobu chtěl. Takže to žádná podělaná výhra nebyla. Pobaveně pootevřel ústa a já nasraně vnikl jazykem dovnitř. Na rtech jsem vnímal chuť vodky a krve.
Hnus.
Hnusnej hnus!
Pak jsem vydechl a jazykem pokračoval dál. Ježiš, ten hnus byl naprosto omamující. Chuť jeho úst mi explodovala na jazyku společně s myšlenkou, že jsem, zatraceně, políbil toho největšího psychopata, magora, labila, toho nejnebezpečnějšího člověka, kterýho jsem znal, kterýho můj kluk nesnášel.
Odtrhl jsem se od něj a chvíli váhavě postával a sledoval malé vyšité logo na jeho tričku. V ústech mi zůstávala hořká pachuť, ale nebylo to kombinací chlastu a krve. Ne. Byla to ta myšlenka. Můj kluk. Nakrabatil jsem skoro instinktivně čelo.
Až na to, že Lukáš nebyl můj kluk.
Až na to, že tenhle magor naproti mně stál a jen mě sledoval. Neřekl ne. Neřekl ano. Jen čekal, co udělám. Z nepochopitelného důvodu jsem měl pocit, že tahle chvíle něco znamená. Ne že bych byl zamilovanej a právě si vybíral tohohle nebezpečnýho cvoka za životního partnera. Bylo to něco ve mně. Něco, co jsem nedokázal pojmenovat, co mě trochu děsilo a v jeho přítomnosti jsem to těžko ovládal. Napadlo mě, že jsme nikdy nebyli sami. A že koupelna jiskří očekáváním. Že se tvrdým klínem otírám o něj.
Že chci víc.
Pevně jsem sevřel okraj jeho trička a zadíval se mu do očí, nekompromisně. Nechtěl jsem litovat. Ten blbeček si to vyložil po svém a výsměšně se ušklíbl, úplně jsem cítil, že jestli otevře hubu, vypadne z něj něco podobně infantilního jako roztomilý štěně, takže jsem se rozhodl mu ji radši preventivně zavřít a znovu jsem se přitiskl na jeho ústa. Tentokrát mi vyšel vstříc skoro okamžitě a jeho jazyk se tvrdě střetl s mým. Nebylo v tom porozumění, spíš výzva. A vyhrával. I když jsem se nechtěl vzdát. Polilo mě horko a ten hladový polibek mě úplně pohltil. Zavřel jsem oči, přitáhl si ho za zátylek k sobě a přitiskl se k němu. Musel jsem stát na špičkách. Ve rtu mě bodal každý pohyb a ta bolest se podivně mísila s drsnými polibky. Motala se mi hlava. A jeho ruka se zvedla a přistála mi na zadku.
Pane bože.
Přetahovaly jsme se a prali, a pak jsem ho najednou kousal do spodního rtu a on varovně vrčel. Moje péro sebou divoce škubalo na jeho břiše. Odtrhl jsem se a hlasitě dýchal. Pustil mě, když jsem se vymanil z jeho sevření. Krokem vzad jsem mezi námi udělal prostor a pokusil se vzpamatovat, ale vzduch v místnosti byl vydýchaný a mě bylo horko.
Absurdní. Ježiš, celá tahle situace byla úplně mimo!
„Líbí se ti to?“ usmál jsem se skoro nevinně a zatahal se za fialové konečky. Moje vlasy, samozřejmě. Nový piercing. Vůbec jsem nemluvil o tom, jak jsem mu před minutou náruživě strkal jazyk do pusy.
Zatraceně, Adriane!
Nešlo si pomoct. Pomalu jsem přejel jazykem po napuchlém rtu a podíval se na něj. Moje srdce zase bušilo jako splašené. A v klíně mi bolestivě tepalo. Jestli jsem měl couvnout? O tom jsem nepřemýšlel. Protože jsem věděl, že jo. Přimhouřenýma očima mě bez hnutí sledoval a já neměl ponětí, na co myslí. Sledoval mé rty. Brněly. Bál jsem se, a přesto jsem si drze přejel pomalu špičkou jazyka drobnou ranku. Neuhnul. A já věděl, že tohle rozhodnutí je špatné.
Udělal jsem krok k němu. Vůně kůže a cigaret. Vdechl jsem ji nosem. A pak se na něj podíval zpříma a drze.
„Protože mě jo..“`],
  },
};

export default function TimedSecretPage({ secret }) {
  const config = SECRET_CONFIG[secret] || SECRET_CONFIG.key;
  const [available, setAvailable] = useState(() => isSecretAvailable(config.startMinute, config.endMinute));
  const [chapterIndex, setChapterIndex] = useState(0);
  const { isAdmin, checked } = useAdminStatus();
  const preview = Boolean(isAdmin && checked);

  useEffect(() => {
    const update = () => setAvailable(isSecretAvailable(config.startMinute, config.endMinute));
    update();
    const timer = window.setInterval(update, 10000);
    return () => window.clearInterval(timer);
  }, [config.startMinute, config.endMinute]);

  return (
    <main className={`timed-secret-page timed-secret-page--${secret}`} style={{ "--secret-background": `url("${config.background}")` }}>
      {preview && !available && <div className="timed-secret-admin-preview" role="status">Administrátorský náhled · běžně otevřeno {config.hours}</div>}
      {available || preview ? (
        <div className="timed-secret-content-wrap">
          <header className="timed-secret-heading">
            <span className="timed-secret-kicker">Bonusový příběh</span>
            <h1>{config.title}</h1>
            <span className="timed-secret-heading-rule" aria-hidden="true" />
          </header>
          <section className="timed-secret-text-panel" aria-label="Text tajné stránky">
            <div className="timed-secret-chapter-bar">
              <button
                type="button"
                className="timed-secret-chapter-arrow"
                onClick={() => setChapterIndex((current) => Math.max(0, current - 1))}
                disabled={chapterIndex === 0}
                aria-label="Předchozí kapitola"
                title="Předchozí kapitola"
              >
                ‹
              </button>
              <div className="timed-secret-chapter-heading">
                {config.narrators?.[chapterIndex] && <span className="timed-secret-narrator">{config.narrators[chapterIndex]}</span>}
                <span className="timed-secret-chapter-count">{config.chapters[chapterIndex] || `Kapitola ${chapterIndex + 1}`}</span>
              </div>
              <button
                type="button"
                className="timed-secret-chapter-arrow"
                onClick={() => setChapterIndex((current) => Math.min(config.chapters.length - 1, current + 1))}
                disabled={chapterIndex >= config.chapters.length - 1}
                aria-label="Další kapitola"
                title="Další kapitola"
              >
                ›
              </button>
            </div>
            {config.texts?.[chapterIndex] ? (
              <div className="timed-secret-scroll" tabIndex={0}>
                {config.texts[chapterIndex].split("\n\n").map((paragraph, index) => <p key={index}>{paragraph}</p>)}
              </div>
            ) : (
              <div className="timed-secret-scroll timed-secret-scroll--empty" tabIndex={0}>
                <p className="timed-secret-placeholder">{secret === "brush" ? "Tady brzy začne Adriho příběh…" : "Tato kapitola bude brzy doplněna…"}</p>
              </div>
            )}
          </section>
          <footer className="timed-secret-footer">
            <span>Dostupné {config.hours}</span>
            <Link to={config.returnTo} className="timed-secret-back">Zpět na web</Link>
          </footer>
        </div>
      ) : (
        <section className="timed-secret-closed" aria-live="polite">
          <span className="timed-secret-kicker">Bonusový příběh</span>
          <h1>Každé tajemství má svůj čas.</h1>
          <p>Tahle stránka se otevírá pouze mezi {config.hours}.</p>
          <Link to={config.returnTo} className="timed-secret-back">Zpět na web</Link>
        </section>
      )}
    </main>
  );
}
