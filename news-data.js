// Editorial archive. Add a unique slug, an ISO date and plain-text sections for each post.
// Published updates describe changes already present in the game; proposals live separately.
window.HSW_NEWS_POSTS = [
  {id:'nove-logo',date:'2026-12-11',category:'announcement',title:'Nový znak. Stejná ocel.',summary:'Panther v kruhovém znaku je novou tváří Hard Steel War — od hangáru až po ikonu na telefonu.',visual:'HSW',sections:[
    {heading:'Panther v hlavní roli',text:'Hard Steel War má nový znak s tankem Panther v kruhu a v charakteristické zelené barvě hry. Najdeš ho v horní liště hangáru, na kartě prohlížeče i mezi ikonami nainstalované aplikace.'},
    {heading:'Hra na dosah',text:'Nové ikony se používají také při přidání hry na plochu telefonu. Po načtení aktuální verze webu se vzhled sjednotí s hangárem. Jde o vizuální změnu; tanky a postup zůstávají navázané na tvůj dosavadní profil.'}
  ]},
  {id:'nove-stroje-heat',date:'2026-12-08',category:'update',title:'Pět nových strojů. Nové možnosti v boji.',summary:'Puma, Panther A, M24 Chaffee, M36 Jackson a PT-76B rozšiřují výzkum. Přichází také munice HEAT a plavání.',visual:'+05',sections:[
    {heading:'Posily pro všechny tři národy',text:'Výzkumný strom dostal pět vozidel s vlastními modely, výzbrojí, pancířem, posádkou a moduly. Každý stroj nabízí jiný způsob boje — od rychlých obchvatů po palebnou podporu z dálky.',items:['Německo: Sd.Kfz. 234/2 Puma je osmikolový startovní průzkumník. Panther A navazuje na Panzer IV H ve větvi středních tanků.','USA: M24 Chaffee rozšiřuje startovní lehké tanky. M36 Jackson s 90mm kanónem navazuje na M18 ve větvi stíhačů tanků.','SSSR: PT-76B je nový startovní lehký tank. BTR-80A se nyní zkoumá přímo z něj. Nová startovní vozidla se odemykají i v existujícím postupu.']},
    {heading:'HEAT: průbojnost i na dálku',text:'Kumulativní munice neztrácí průbojnost se vzdáleností. Sklon pancíře se ale započítává v plné míře a velmi šikmý zásah nemusí správně aktivovat zapalovač. Za pancířem působí úzký kumulativní proud na posádku a moduly. PT-76B používá HEAT s průbojností 280 mm; stejný model účinku využívá také raketa BMPT.'},
    {heading:'Přes řeku s PT-76',text:'PT-76 se v hluboké vodě nepotopí. Plave rychlostí až 18 km/h a vodní pohon umožňuje pohyb i s poškozeným pásem. Upravený břeh ostrova v údolí usnadňuje návrat na souš. Lehký pancíř ovšem zůstává slabinou: vodu používej k přesunu, ne jako náhradu krytu.'},
    {heading:'Vyzkoušej zásah před bitvou',text:'Munici HEAT rozpozná také simulátor, HUD a kamera zásahu. Porovnej úhel dopadu a dráhu po průstřelu v simulátoru v hlavní navigaci hry.'}
  ]},
  {id:'prustrel-a-kamery',date:'2026-12-07',category:'update',title:'Každý zásah má svůj příběh',summary:'Model průstřelu, kamera zásahu a smrti i simulátor střel pomáhají porozumět souboji.',visual:'AP / HE',sections:[
    {heading:'Pancíř není jen jedno číslo',text:'Aktualizovaný model průstřelu pracuje s místem dopadu, pancířem a dráhou střely. Zásah proto může ovlivnit konkrétní části tanku a posádku. Při boji se vyplatí hledat slabá místa a správně natáčet korbu.'},
    {heading:'Podívej se dovnitř zásahu',text:'Kamera zásahu a kamera po zničení tanku ukazují, co se při střetu stalo. Rentgenový pohled se soustředí na zdraví posádky a vnitřních částí. Díky tomu můžeš lépe poznat, proč tank přestal střílet nebo proč byl vyřazen.'},
    {heading:'Střelecký simulátor',text:'V hlavní navigaci otevři Simulátor. Je určený k experimentování se střelbou a pancířem mimo běžnou bitvu. Vyzkoušej různé cíle a úhly dřív, než zamíříš na bojiště.'}
  ]},
  {id:'vyzkumny-strom',date:'2026-12-07',category:'update',title:'Přehlednější cesta k dalšímu tanku',summary:'Výzkum je rozdělený podle národů, rolí a úrovní. Najdi si vlastní cestu garáží.',visual:'I → VI',sections:[
    {heading:'Tři národy, čtyři směry',text:'Výzkumný strom má samostatné části pro Německo, USA a SSSR. Vozidla se řadí do větví lehkých, středních a těžkých tanků a stíhačů tanků. Pásy úrovní pomáhají porovnat postup napříč větvemi.'},
    {heading:'Co zkoumat dál?',text:'Propojení karet ukazuje návaznosti mezi vozidly. U zamčeného stroje zjistíš, který tank mu předchází a kolik výzkumných bodů potřebuješ. Při výběru se řiď rolí: pohyblivost pro obchvaty, pancíř pro průlom nebo dělo pro podporu na dálku.'}
  ]},
  {id:'opravy-ukladani',date:'2026-12-07',category:'announcement',title:'Spolehlivější ukládání mezi kartami',summary:'Oprava falešných konfliktů při ukládání postupu do cloudu.',visual:'SYNC',sections:[
    {heading:'Méně zbytečných konfliktů',text:'Opravené ukládání rozpoznává situace, kdy server postup přijal, ale odpověď se ztratila. Zlepšuje také práci s více otevřenými kartami. Tyto situace dříve mohly vyvolat hlášení o konfliktu, i když nešlo o skutečně odlišný postup.'},
    {heading:'Když se postup opravdu liší',text:'Pokud je v účtu novější postup z jiného zařízení, otevři správu hráčského účtu a zkontroluj nabízené možnosti. Hlášení skutečného konfliktu pomáhá zabránit přepsání odlišného postupu.'}
  ]},
  {id:'teren-a-boti',date:'2026-11-30',category:'update',title:'Plynulejší terén. Chytřejší průjezdy.',summary:'Opravy skrytých hran terénu, jízdy po zimním hřebeni a cest botů kolem živých plotů.',visual:'MAP / FIX',sections:[
    {heading:'Terén, který odpovídá obrazu',text:'Úpravy odstraňují skryté hrany v terénu a zlepšují jízdu přes zimní hřeben. Tank se má pohybovat podle povrchu, který vidíš, bez překvapivých schodů a prudkého houpání korby.'},
    {heading:'Bot se musí vejít',text:'Plánování cest botů lépe respektuje živé ploty. Vozidla mají hledat průjezd kolem překážek a méně se zasekávat při pokusu projet skrz ně.'}
  ]},
  {id:'posadka-a-zvuk',date:'2026-11-29',category:'update',title:'Posádka, zpětný ráz a hlas IS-2',summary:'Navazující úpravy posádky doplňuje zvuk kanónu IS-2 a výraznější odezva výstřelu.',visual:'122 MM',sections:[
    {heading:'Výstřel, který pocítíš',text:'IS-2 má vlastní zvuk kanónu. Výstřel doprovází zpětný ráz a pohyb kamery, aby palba těžkého děla měla odpovídající odezvu.'},
    {heading:'Další ladění vnitřních systémů',text:'Změny navazují na přepracování posádky a modulů z 26. listopadu. Sleduj stav svého tanku v HUD a přizpůsob taktiku tomu, kdo a co je po zásahu stále funkční.'}
  ]},
  {id:'vnitrnosti-tanku',date:'2026-11-26',category:'update',title:'Uvnitř oceli: posádka a moduly',summary:'Jednotliví členové posádky, rentgenový HUD a přepracované pásy i munice.',visual:'X-RAY',sections:[
    {heading:'Tank tvoří lidé a technika',text:'Vnitřní model tanku rozlišuje jednotlivé členy posádky. Poškození konkrétního člena nebo modulu ovlivňuje chování vozidla. Zásahy tak získávají význam i tehdy, když tank okamžitě nezničí.'},
    {heading:'Přehled o poškození',text:'Rentgenový HUD zobrazuje stav uvnitř tanku. Aktualizace zahrnuje také změny pásů a munice. Sleduj poškození a využívej krytí, než se z částečně vyřazeného tanku stane snadný cíl.'}
  ]},
  {id:'customizace',date:'2026-12-12',category:'info',title:'Vlastní vzhled dnes. Vlastní nápady pro zítřek.',summary:'Jak se liší úprava tanku v dílně od návrhu nového komunitního vozidla nebo funkce.',visual:'CUSTOM',sections:[
    {heading:'Uprav si svůj stroj',text:'Hard Steel War nabízí úpravy vzhledu tanků a práci s vlastními 3D modely v herní dílně. Jde o přizpůsobení vzhledu existujícího vozidla.'},
    {heading:'Navrhni custom tank',text:'V komunitní části Hard Steel News vyber Přidat návrh a typ Custom tank. K odeslání stačí e-mail bez registrace; adresa nebude veřejná. Uveď název, roli a přínos pro hru. Volitelně připoj národ, výzbroj, pancíř, rychlost a slabiny. U smyšleného vozidla to napiš přímo do popisu.'},
    {heading:'Navrhni vlastní funkci',text:'Vyber typ Custom funkce a popiš, co by hráč dělal a proč by to zlepšilo hru. Ostatní hráči mohou návrh podpořit. Hlasy slouží jako zpětná vazba pro vývoj; samy o sobě neznamenají schválení ani termín vydání.'}
  ]},
  {id:'ucty-a-ukladani',date:'2026-11-21',category:'info',title:'Tvůj postup patří k tvému účtu',summary:'Přihlašování e-mailem, potvrzení registrace a ukládání herního postupu do cloudu.',visual:'PLAYER ID',sections:[
    {heading:'Hráčský účet přes e-mail',text:'Hráčský účet používá e-mailovou adresu a heslo. Novou registraci je potřeba potvrdit přes e-mail. Účet otevřeš tlačítkem v horní liště hry.'},
    {heading:'Postup na dalších zařízeních',text:'Přihlášený hráč může ukládat postup do cloudu a používat jej po přihlášení na dalších zařízeních. Hra si uchovává místní postup také v prohlížeči. Při skutečném konfliktu zkontroluj správu účtu před výběrem postupu.'},
    {heading:'Správa účtu a obnova přístupu',text:'Ve správě účtu najdeš změnu přezdívky, e-mailu a hesla. Zapomenuté heslo obnovíš přes přihlašovací formulář. Informace o ukládaných údajích jsou dostupné v části Cookies a soukromí ve hře.'}
  ]},
  {id:'top5',date:'2026-11-11',category:'info',title:'Měsíční TOP 5: jak se zapojit',summary:'Žebříček, podmínky započítání bitvy a soutěž o web zdarma na jednom místě.',visual:'TOP / 5',sections:[
    {heading:'Počítá se tvoje nejlepší bitva',text:'TOP 5 najdeš v hlavní navigaci hry. Měsíční pořadí vychází z nejlepší dokončené tankové bitvy, kterou odehraješ přihlášený. Zombie a tréninkový multiplayer se do této soutěže nezapočítávají.'},
    {heading:'Nezapomeň na kontakt',text:'Pro účast v soutěži o web zdarma musí mít účet vyplněný Instagram, Discord nebo e-mail. Kontakty nejsou veřejné. Podrobnosti si vždy zkontroluj přímo na stránce TOP 5 ve hře.'},
    {heading:'Konec měsíce podle Prahy',text:'Měsíc končí o půlnoci podle času v Praze. Při shodném skóre rozhoduje dříve dosažený výsledek. Vedle měsíčního žebříčku můžeš zobrazit také rekordy hráčských účtů.'}
  ]}
];
