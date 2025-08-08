import React, { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, Plus, RefreshCcw, Trash2 } from "lucide-react";
import { motion } from "framer-motion";

// -----------------------------
// AUTH & KONFIG – PIN alapú ideiglenes bejelentkezés
// -----------------------------

type UserRole = "admin" | "driver";

type User = { name: string; role: UserRole };

const USERS_BY_PIN: Record<string, User> = {
  // Admin
  "0717": { name: "Admin", role: "admin" },
  // Sofőrök
  "111111": { name: "Ákos", role: "driver" },
  "222222": { name: "Gyuri", role: "driver" },
  "333333": { name: "Vasárnapi", role: "driver" },
};

function validatePin(pin: string): User | null {
  return USERS_BY_PIN[pin] ?? null;
}

// -----------------------------
// TÍPUSOK
// -----------------------------

type CrateTypeId = string; // pl.: "M10", "M20" stb.

type Partner = {
  id: string;
  name: string; // Kötelező
  contact?: string; // TELEFON/EMAIL – testreszabható
  note?: string;
};

type CrateType = {
  id: CrateTypeId; // pl. M10
  label: string; // pl. M10 (kicsi), M20 (nagy)
  archived?: boolean; // archivált típus – új mozgásnál ne legyen választható
};

type Movement = {
  id: string;
  partnerId: string;
  direction: "out" | "in"; // out = láda kiadása partnernek; in = visszahozatal
  crateTypeId: CrateTypeId;
  qty: number;
  date: string; // ISO dátum (YYYY-MM-DD)
  note?: string;
  driverName?: string; // rögzítő felhasználó neve
};

// -----------------------------
// ÁLLANDÓK
// -----------------------------

const DEFAULT_CRATE_TYPES: CrateType[] = [
  { id: "M10", label: "M10 – kicsi láda", archived: false },
  { id: "M20", label: "M20 – nagy láda", archived: false },
];

const LS_KEYS = {
  partners: "crateapp.partners",
  crateTypes: "crateapp.crateTypes",
  movements: "crateapp.movements",
  session: "crateapp.session",
};

// Speciális jelölő a "(Összes)" opcióhoz Selectekben – NEM ÜRES!
const SELECT_ALL = "__ALL__";

// -----------------------------
// SEGÉDFÜGGVÉNYEK (tesztelhető, tiszta függvények)
// -----------------------------

function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function save<T>(key: string, value: T) {
  localStorage.setItem(key, JSON.stringify(value));
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function toCSV(rows: Record<string, string | number>[]) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const escape = (v: any) => `"${String(v ?? "").replaceAll(""", '""')}"`;
  const csv = [headers.map(escape).join(",")]
    .concat(rows.map((r) => headers.map((h) => escape(r[h])).join(",")))
    .join("\n");
  return csv;
}

// Segédfüggvény: megfelel-e a mozgás a szűrőknek (partner/típus)
export function movementMatchesFilters(
  m: { partnerId: string; crateTypeId: string },
  filterPartner: string,
  filterType: string,
  partnersById: Record<string, Partner>,
  crateTypesById: Record<string, CrateType>
): boolean {
  const partnerOk = !filterPartner || (partnersById[filterPartner] ? m.partnerId === filterPartner : true);
  const typeOk = !filterType || (crateTypesById[filterType] ? m.crateTypeId === filterType : true);
  return partnerOk && typeOk;
}

// Ládatípus címke megjelenítése – ha törölt, jelezzük
export function formatCrateTypeLabel(map: Record<string, CrateType>, id: string): string {
  return map[id]?.label ?? `${id} (törölt)`;
}

// Mozgásokból partner|ládatípus kulcsra összesítés
export function computeBalances(movements: Movement[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const m of movements) {
    const key = `${m.partnerId}|${m.crateTypeId}`;
    const sign = m.direction === "out" ? 1 : -1; // kiadás növeli a partnernél lévő ládát
    const prev = map.get(key) || 0;
    const next = prev + sign * (Number.isFinite(m.qty as number) ? (m.qty as number) : 0);
    map.set(key, next);
  }
  return map;
}

export function canDeleteCrateType(crateTypeId: string, movements: Movement[]): boolean {
  return movements.every((m) => m.crateTypeId !== crateTypeId);
}

export function visibleCrateTypesForEntry(crateTypes: CrateType[]): CrateType[] {
  return crateTypes.filter((c) => !c.archived);
}

// -----------------------------
// FŐ KOMPONENS
// -----------------------------

export default function App() {
  // PARTNEREK
  const [partners, setPartners] = useState<Partner[]>(() => load(LS_KEYS.partners, [] as Partner[]));
  // LÁDATÍPUSOK
  const [crateTypes, setCrateTypes] = useState<CrateType[]>(() => load(LS_KEYS.crateTypes, DEFAULT_CRATE_TYPES));
  // MOZGÁSOK (kiadás / visszahozatal)
  const [movements, setMovements] = useState<Movement[]>(() => load(LS_KEYS.movements, [] as Movement[]));
  // SESSION
  const [user, setUser] = useState<User | null>(() => load(LS_KEYS.session, null as User | null));

  useEffect(() => save(LS_KEYS.partners, partners), [partners]);
  useEffect(() => save(LS_KEYS.crateTypes, crateTypes), [crateTypes]);
  useEffect(() => save(LS_KEYS.movements, movements), [movements]);
  useEffect(() => save(LS_KEYS.session, user), [user]);

  // EGYSZERŰ SZÁMLÁLÓ: partner x ládatípus egyenlege
  const balances = useMemo(() => computeBalances(movements), [movements]);

  const partnersById = useMemo(() => Object.fromEntries(partners.map((p) => [p.id, p])), [partners]);
  const crateTypesById = useMemo(() => Object.fromEntries(crateTypes.map((c) => [c.id, c])), [crateTypes]);

  const resetAll = () => {
    if (!confirm("Biztosan törlöd az összes adatot?")) return;
    setPartners([]);
    setCrateTypes(DEFAULT_CRATE_TYPES);
    setMovements([]);
  };

  if (!user) {
    return <LoginScreen onLogin={setUser} />;
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="max-w-6xl mx-auto space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold">Ládanyilvántartó</h1>
            <div className="text-sm text-gray-500">Bejelentkezve: <span className="font-medium">{user.name}</span> ({user.role === 'admin' ? 'Admin' : 'Sofőr'})</div>
          </div>
          <div className="flex gap-2">
            <ExportCSV partners={partners} crateTypes={crateTypes} movements={movements} />
            {user.role !== 'admin' && (
              <Button variant="secondary" onClick={() => setUser(null)} title="Admin mód">
                Kijelentkezés / Admin mód
              </Button>
            )}
            {user.role === 'admin' && (
              <>
                <Button variant="secondary" onClick={() => setUser(null)}>Kijelentkezés</Button>
                <Button variant="destructive" onClick={resetAll} title="Minden törlése">
                  <Trash2 className="w-4 h-4" /> Törlés
                </Button>
              </>
            )}
          </div>
        </header>

        <Tabs defaultValue="movements">
          <TabsList className="grid grid-cols-5 w-full md:w-auto">
            <TabsTrigger value="movements">Mozgások</TabsTrigger>
            <TabsTrigger value="balances">Egyenlegek</TabsTrigger>
            {user.role === 'admin' && <TabsTrigger value="partners">Partnerek</TabsTrigger>}
            {user.role === 'admin' && <TabsTrigger value="settings">Beállítások</TabsTrigger>}
            <TabsTrigger value="tests">Teszt</TabsTrigger>
          </TabsList>

          <TabsContent value="movements">
            <MovementEntry user={user} partners={partners} crateTypes={crateTypes} onAdd={(m) => setMovements((s) => [{ ...m, id: uid("mv") }, ...s])} />
            <MovementTable movements={movements} partnersById={partnersById} crateTypesById={crateTypesById} onDelete={(id) => setMovements((s) => s.filter((m) => m.id !== id))} user={user} />
          </TabsContent>

          <TabsContent value="balances">
            <BalancesTable balances={balances} partnersById={partnersById} crateTypes={crateTypes} />
          </TabsContent>

          {user.role === 'admin' && (
            <TabsContent value="partners">
              <PartnersCard partners={partners} setPartners={setPartners} />
            </TabsContent>
          )}

          {user.role === 'admin' && (
            <TabsContent value="settings">
              <SettingsCard crateTypes={crateTypes} setCrateTypes={setCrateTypes} movements={movements} />
            </TabsContent>
          )}

          <TabsContent value="tests">
            <TestsPanel />
          </TabsContent>
        </Tabs>
      </motion.div>
    </div>
  );
}

// -----------------------------
// LOGIN KOMPONENS
// -----------------------------

function LoginScreen({ onLogin }: { onLogin: (u: User) => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = () => {
    const user = validatePin(pin.trim());
    if (!user) {
      setErr("Hibás PIN. Próbáld újra.");
      return;
    }
    onLogin(user);
  };

  return (
    <div className="min-h-screen grid place-items-center bg-gray-50 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Belépés PIN-kóddal</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label>PIN</Label>
            <Input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="PIN megadása" />
          </div>
          {err && <div className="text-sm text-red-600">{err}</div>}
          <div className="flex justify-end">
            <Button onClick={submit}>Belépés</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// -----------------------------
// KOMPONENSEK
// -----------------------------

function MovementEntry({ user, partners, crateTypes, onAdd }: {
  user: User;
  partners: Partner[];
  crateTypes: CrateType[];
  onAdd: (m: Omit<Movement, "id">) => void;
}) {
  const activeCrateTypes = useMemo(() => visibleCrateTypesForEntry(crateTypes), [crateTypes]);
  const [partnerId, setPartnerId] = useState<string>(partners[0]?.id || "");
  const [direction, setDirection] = useState<Movement["direction"]>("out");
  const [crateTypeId, setCrateTypeId] = useState<string>(activeCrateTypes[0]?.id || "");
  const [qty, setQty] = useState<string>("1");
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState<string>("");

  useEffect(() => {
    if (!partnerId && partners[0]) setPartnerId(partners[0].id);
  }, [partners, partnerId]);

  // Ha a kiválasztott ládatípus közben archiválódott, ürítsük a választást
  useEffect(() => {
    if (crateTypeId && !activeCrateTypes.some((c) => c.id === crateTypeId)) {
      setCrateTypeId("");
    }
  }, [activeCrateTypes, crateTypeId]);

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Új mozgás rögzítése {user ? `– ${user.name}` : ''}</CardTitle>
      </CardHeader>
      <CardContent className="grid md:grid-cols-6 gap-3">
        <div className="md:col-span-2">
          <Label>Partner</Label>
          <Select value={partners.some(p => p.id === partnerId) ? partnerId : undefined} onValueChange={setPartnerId}>
            <SelectTrigger>
              <SelectValue placeholder="Válassz partnert" />
            </SelectTrigger>
            <SelectContent>
              {partners.length === 0 && <div className="p-2 text-sm">Nincs partner. Vedd fel a Partner fülön.</div>}
              {partners.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label>Irány</Label>
          <Select value={direction} onValueChange={(v) => setDirection(v as Movement["direction"]) }>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="out">Kiadás (náluk lesz több)</SelectItem>
              <SelectItem value="in">Visszahozatal</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label>Ládatípus</Label>
          <Select value={activeCrateTypes.some(c => c.id === crateTypeId) ? crateTypeId : undefined} onValueChange={setCrateTypeId}>
            <SelectTrigger>
              <SelectValue placeholder={activeCrateTypes.length ? "Válassz ládatípust" : "Nincs aktív ládatípus"} />
            </SelectTrigger>
            <SelectContent>
              {activeCrateTypes.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label>Mennyiség</Label>
          <Input
            type="number"
            min={1}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </div>

        <div>
          <Label>Dátum</Label>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>

        <div className="md:col-span-6">
          <Label>Megjegyzés</Label>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="pl. sofőr neve, bizonylatszám…" />
        </div>

        <div className="md:col-span-6 flex items-center justify-end gap-2">
          <Button onClick={() => {
            if (!partnerId) return alert("Válassz partnert!");
            if (!crateTypeId) return alert("Válassz ládatípust!");
            const v = parseInt(qty, 10);
            if (!Number.isFinite(v) || v <= 0) return alert("Adj meg érvényes mennyiséget!");
            onAdd({ partnerId, direction, crateTypeId, qty: v, date, note, driverName: user.name });
            setQty("1");
            setNote("");
          }}>
            <Plus className="w-4 h-4" /> Rögzítés
          </Button>
          <Button variant="secondary" onClick={() => {
            setDirection("out");
            setCrateTypeId(activeCrateTypes[0]?.id || "");
            setQty("1");
            setDate(new Date().toISOString().slice(0, 10));
            setNote("");
          }}>
            <RefreshCcw className="w-4 h-4" /> Űrlap tisztítása
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function MovementTable({ user, movements, partnersById, crateTypesById, onDelete }: {
  user: User;
  movements: Movement[];
  partnersById: Record<string, Partner>;
  crateTypesById: Record<string, CrateType>;
  onDelete: (id: string) => void;
}) {
  const [filterPartner, setFilterPartner] = useState<string>("");
  const [filterType, setFilterType] = useState<string>("");

  const filtered = useMemo(() => movements.filter((m) => (
    movementMatchesFilters(m, filterPartner, filterType, partnersById, crateTypesById)
  )), [movements, filterPartner, filterType, partnersById, crateTypesById]);

  return (
    <Card>
      <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
        <CardTitle>Rögzített mozgások</CardTitle>
        <div className="flex gap-2">
          {/* Partner szűrő */}
          <Select
            value={filterPartner && partnersById[filterPartner] ? filterPartner : SELECT_ALL}
            onValueChange={(v) => setFilterPartner(v === SELECT_ALL ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Szűrés partner szerint" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_ALL}>(Összes partner)</SelectItem>
              {Object.values(partnersById).map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Típus szűrő */}
          <Select
            value={filterType && crateTypesById[filterType] ? filterType : SELECT_ALL}
            onValueChange={(v) => setFilterType(v === SELECT_ALL ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Szűrés típus szerint" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_ALL}>(Összes típus)</SelectItem>
              {Object.values(crateTypesById).map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.label}{c.archived ? " (archív)" : ""}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {(filterPartner || filterType) && (
            <Button variant="secondary" onClick={() => { setFilterPartner(""); setFilterType(""); }}>
              Szűrők törlése
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Dátum</TableHead>
                <TableHead>Sofőr</TableHead>
                <TableHead>Partner</TableHead>
                <TableHead>Irány</TableHead>
                <TableHead>Típus</TableHead>
                <TableHead>Mennyiség</TableHead>
                <TableHead>Megjegyzés</TableHead>
                <TableHead className="text-right">Művelet</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap">{m.date}</TableCell>
                  <TableCell>{m.driverName || "–"}</TableCell>
                  <TableCell>{partnersById[m.partnerId]?.name || "?"}</TableCell>
                  <TableCell>{m.direction === "out" ? "Kiadás" : "Visszahozatal"}</TableCell>
                  <TableCell>{formatCrateTypeLabel(crateTypesById, m.crateTypeId)}</TableCell>
                  <TableCell>{m.qty}</TableCell>
                  <TableCell className="max-w-[24rem] truncate" title={m.note}>{m.note}</TableCell>
                  <TableCell className="text-right">
                    {user.role === 'admin' && (
                      <Button variant="ghost" onClick={() => onDelete(m.id)} title="Törlés">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-sm text-gray-500">Még nincs adat.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function BalancesTable({ balances, partnersById, crateTypes }: {
  balances: Map<string, number>;
  partnersById: Record<string, Partner>;
  crateTypes: CrateType[];
}) {
  const rows = useMemo(() => {
    const out: { partnerId: string; partnerName: string; sums: Record<string, number>; total: number }[] = [];
    for (const p of Object.values(partnersById)) {
      const sums: Record<string, number> = {};
      let total = 0;
      for (const ct of crateTypes) {
        const key = `${p.id}|${ct.id}`;
        const val = balances.get(key) || 0;
        sums[ct.id] = val;
        total += val;
      }
      out.push({ partnerId: p.id, partnerName: p.name, sums, total });
    }
    // Rendezés: legtöbb kint lévő láda szerint
    out.sort((a, b) => b.total - a.total);
    return out;
  }, [balances, partnersById, crateTypes]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Aktuális egyenlegek</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Partner</TableHead>
                {crateTypes.map((ct) => (
                  <TableHead key={ct.id}>{ct.label}</TableHead>
                ))}
                <TableHead>Összesen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.partnerId}>
                  <TableCell>{r.partnerName}</TableCell>
                  {crateTypes.map((ct) => (
                    <TableCell key={ct.id}>{r.sums[ct.id]}</TableCell>
                  ))}
                  <TableCell className="font-medium">{r.total}</TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={crateTypes.length + 2} className="text-center text-sm text-gray-500">Nincs partner / mozgás.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function PartnersCard({ partners, setPartners }: { partners: Partner[]; setPartners: React.Dispatch<React.SetStateAction<Partner[]>> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");

  const add = () => {
    if (!name.trim()) return alert("A partner neve kötelező.");
    setPartners((s) => [...s, { id: uid("p"), name: name.trim(), contact: contact.trim() || undefined, note: note.trim() || undefined }]);
    setName("");
    setContact("");
    setNote("");
    setOpen(false);
  };

  const remove = (id: string) => {
    if (!confirm("Biztosan törlöd a partnert? (A mozgások nem törlődnek.)")) return;
    setPartners((s) => s.filter((p) => p.id !== id));
  };

  return (
    <Card>
      <CardHeader className="flex items-center justify-between">
        <CardTitle>Partnerek</CardTitle>
        {/* Egyszerű "modal" – saját vezérléssel */}
        <div>
          {!open && (
            <Button onClick={() => setOpen(true)}><Plus className="w-4 h-4" /> Új partner</Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {open && (
          <div className="dialog-overlay">
            <div className="dialog-content">
              <DialogHeader>
                <DialogTitle>Új partner</DialogTitle>
              </DialogHeader>
              <div className="grid gap-3 py-2">
                <div>
                  <Label>Név *</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <Label>Elérhetőség</Label>
                  <Input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="telefon / email" />
                </div>
                <div>
                  <Label>Megjegyzés</Label>
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
              </div>
              <DialogFooter>
                <Button onClick={() => setOpen(false)} variant="secondary">Mégse</Button>
                <Button onClick={add}>Mentés</Button>
              </DialogFooter>
            </div>
          </div>
        )}

        <div className="overflow-auto mt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Név</TableHead>
                <TableHead>Elérhetőség</TableHead>
                <TableHead>Megjegyzés</TableHead>
                <TableHead className="text-right">Művelet</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {partners.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.name}</TableCell>
                  <TableCell>{p.contact}</TableCell>
                  <TableCell className="max-w-[24rem] truncate" title={p.note}>{p.note}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" onClick={() => remove(p.id)} title="Törlés">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {partners.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-sm text-gray-500">Még nincs partner.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function SettingsCard({ crateTypes, setCrateTypes, movements }: { crateTypes: CrateType[]; setCrateTypes: React.Dispatch<React.SetStateAction<CrateType[]>>; movements: Movement[] }) {
  const [id, setId] = useState("");
  const [label, setLabel] = useState("");

  const addType = () => {
    const cleanId = id.trim();
    if (!cleanId) return alert("Az azonosító kötelező (pl. M10)");
    if (crateTypes.some((c) => c.id === cleanId)) return alert("Ilyen azonosító már létezik.");
    setCrateTypes((s) => [...s, { id: cleanId, label: label.trim() || cleanId, archived: false }]);
    setId("");
    setLabel("");
  };

  const toggleArchive = (rid: string, makeArchived: boolean) => {
    setCrateTypes((s) => s.map((c) => (c.id === rid ? { ...c, archived: makeArchived } : c)));
  };

  const removeType = (rid: string) => {
    // Megmutatjuk, ha használatban van, de ettől függetlenül engedjük a törlést – erős megerősítéssel
    const usedCount = movements.filter((m) => m.crateTypeId === rid).length;
    const msg = usedCount > 0
      ? `Erre a ládatípusra ${usedCount} mozgás hivatkozik.\nTörlöd VÉGLEG? A korábbi mozgásoknál a típus "${rid} (törölt)" felirattal fog látszani.`
      : `Biztosan törlöd a ládatípust?`;
    if (!confirm(msg)) return;
    setCrateTypes((s) => s.filter((c) => c.id !== rid));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ládatípusok</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid md:grid-cols-3 gap-3">
          <div>
            <Label>Azonosító *</Label>
            <Input value={id} onChange={(e) => setId(e.target.value.toUpperCase())} placeholder="pl. M10" />
          </div>
          <div>
            <Label>Megnevezés</Label>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="pl. M10 – kicsi láda" />
          </div>
          <div className="flex items-end gap-2">
            <Button onClick={addType}><Plus className="w-4 h-4" /> Hozzáadás</Button>
          </div>
        </div>

        <div className="overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Azonosító</TableHead>
                <TableHead>Megnevezés</TableHead>
                <TableHead>Státusz</TableHead>
                <TableHead className="text-right">Művelet</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {crateTypes.map((c) => {
                const used = !canDeleteCrateType(c.id, movements);
                return (
                  <TableRow key={c.id}>
                    <TableCell>{c.id}</TableCell>
                    <TableCell>{c.label}</TableCell>
                    <TableCell>{c.archived ? "Archivált" : "Aktív"}{used ? " • használatban" : ""}</TableCell>
                    <TableCell className="text-right">
                      {c.archived ? (
                        <Button variant="secondary" onClick={() => toggleArchive(c.id, false)} title="Visszaállítás">Visszaállít</Button>
                      ) : (
                        <Button variant="secondary" onClick={() => toggleArchive(c.id, true)} title="Archiválás">Archivál</Button>
                      )}
                      <Button variant="ghost" onClick={() => removeType(c.id)} title={used ? "Használatban – archiváljuk inkább" : "Végleges törlés"}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {crateTypes.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-sm text-gray-500">Nincsenek típusok.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function ExportCSV({ partners, crateTypes, movements }: { partners: Partner[]; crateTypes: CrateType[]; movements: Movement[] }) {
  const exportAll = () => {
    const pMap = Object.fromEntries(partners.map((p) => [p.id, p]));
    const cMap = Object.fromEntries(crateTypes.map((c) => [c.id, c]));

    const rows = movements.map((m) => ({
      date: m.date,
      partner: pMap[m.partnerId]?.name || m.partnerId,
      direction: m.direction,
      crateType: cMap[m.crateTypeId]?.label || m.crateTypeId,
      qty: m.qty,
      note: m.note || "",
      driver: m.driverName || "",
    }));

    const csv = toCSV(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `ladanyilvantarto_export_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();

    URL.revokeObjectURL(url);
  };

  return (
    <Button variant="secondary" onClick={exportAll} title="Export CSV">
      <Download className="w-4 h-4" /> Export
    </Button>
  );
}

// -----------------------------
// EGYSZERŰ BEÉPÍTETT TESZTEK (futnak és a Teszt fülön látszanak)
// -----------------------------

type TestResult = { name: string; pass: boolean; details?: string };

function runTests(): TestResult[] {
  const results: TestResult[] = [];

  // SELECT_ALL sentinel – nem üres és nem ütközik üres értékkel
  try {
    results.push({ name: "SELECT_ALL definiálva", pass: typeof SELECT_ALL === "string" && SELECT_ALL.length > 0, details: SELECT_ALL });
    results.push({ name: "SELECT_ALL nem üres", pass: SELECT_ALL !== "", details: SELECT_ALL });
  } catch (e: any) {
    results.push({ name: "SELECT_ALL ellenőrzés", pass: false, details: e?.message });
  }

  // validatePin – ismert és ismeretlen PIN
  try {
    const ok = validatePin("111111");
    const nok = validatePin("000000");
    results.push({ name: "validatePin ismert", pass: !!ok && ok.name === "Ákos" && ok.role === "driver", details: JSON.stringify(ok) });
    results.push({ name: "validatePin ismeretlen", pass: nok === null });
  } catch (e: any) {
    results.push({ name: "validatePin teszt", pass: false, details: e?.message });
  }

  // toCSV – üres
  try {
    const r = toCSV([]);
    results.push({ name: "toCSV üres bemenet", pass: r === "", details: `várt: "", kapott: ${JSON.stringify(r)}` });
  } catch (e: any) {
    results.push({ name: "toCSV üres bemenet", pass: false, details: e?.message });
  }

  // toCSV – két sor, fix sorrend
  try {
    const rows = [
      { a: "x", b: 1 },
      { a: "y,z", b: 2 },
    ];
    const got = toCSV(rows);
    const expected = '"a","b"\n"x","1"\n"y,z","2"';
    results.push({ name: "toCSV alap", pass: got === expected, details: got });
  } catch (e: any) {
    results.push({ name: "toCSV alap", pass: false, details: e?.message });
  }

  // toCSV – idézőjelek escapelése
  try {
    const rows = [ { a: 'He said "hi"', b: 0 } ];
    const got = toCSV(rows);
    const expected = '"a","b"\n"He said ""hi""","0"';
    results.push({ name: "toCSV idézőjel escape", pass: got === expected, details: got });
  } catch (e: any) {
    results.push({ name: "toCSV idézőjel escape", pass: false, details: e?.message });
  }

  // computeBalances – egyszerű eset
  try {
    const ms: Movement[] = [
      { id: "1", partnerId: "P", direction: "out", crateTypeId: "M10", qty: 3, date: "2024-01-01" },
      { id: "2", partnerId: "P", direction: "in", crateTypeId: "M10", qty: 1, date: "2024-01-02" },
      { id: "3", partnerId: "P", direction: "out", crateTypeId: "M20", qty: 2, date: "2024-01-03" },
    ];
    const map = computeBalances(ms);
    const k1 = map.get("P|M10") === 2;
    const k2 = map.get("P|M20") === 2;
    results.push({ name: "computeBalances alap", pass: Boolean(k1 && k2), details: `M10=${map.get("P|M10")}, M20=${map.get("P|M20")}` });
  } catch (e: any) {
    results.push({ name: "computeBalances alap", pass: false, details: e?.message });
  }

  // qty bevitel – NaN fallback teszt (szimulált)
  try {
    const ms: Movement[] = [
      { id: "1", partnerId: "P", direction: "out", crateTypeId: "M10", qty: Number("foo") as any, date: "2024-01-01" },
    ];
    const map = computeBalances(ms);
    results.push({ name: "qty NaN kezelése", pass: map.get("P|M10") === 0, details: `M10=${map.get("P|M10")}` });
  } catch (e: any) {
    results.push({ name: "qty NaN kezelése", pass: false, details: e?.message });
  }

  // computeBalances – több visszahozatal, mint kiadás
  try {
    const ms: Movement[] = [
      { id: "1", partnerId: "P", direction: "out", crateTypeId: "M10", qty: 1, date: "2024-01-01" },
      { id: "2", partnerId: "P", direction: "in", crateTypeId: "M10", qty: 2, date: "2024-01-02" },
    ];
    const map = computeBalances(ms);
    results.push({ name: "computeBalances negatív lehet?", pass: map.get("P|M10") === -1, details: `M10=${map.get("P|M10")}` });
  } catch (e: any) {
    results.push({ name: "computeBalances negatív lehet?", pass: false, details: e?.message });
  }

  // visibleCrateTypesForEntry – archivált típusok kizárása
  try {
    const list = visibleCrateTypesForEntry([
      { id: "A", label: "Aktív", archived: false },
      { id: "X", label: "Archív", archived: true },
    ]);
    results.push({ name: "visibleCrateTypesForEntry szűrés", pass: list.length === 1 && list[0].id === "A", details: JSON.stringify(list) });
  } catch (e: any) {
    results.push({ name: "visibleCrateTypesForEntry szűrés", pass: false, details: e?.message });
  }

  // canDeleteCrateType – csak ha nincs hivatkozás
  try {
    const ok = canDeleteCrateType("M10", [ { id: "1", partnerId: "P", direction: "out", crateTypeId: "M20", qty: 1, date: "2024-01-01" } ]);
    const nok = canDeleteCrateType("M10", [ { id: "1", partnerId: "P", direction: "out", crateTypeId: "M10", qty: 1, date: "2024-01-01" } ]);
    results.push({ name: "canDeleteCrateType igaz/hamis", pass: ok === true && nok === false, details: `ok=${ok}, nok=${nok}` });
  } catch (e: any) {
    results.push({ name: "canDeleteCrateType igaz/hamis", pass: false, details: e?.message });
  }

  // movementMatchesFilters – üres szűrők: minden átmegy
  try {
    const partnersById = { P: { id: "P", name: "Partner" } as Partner };
    const crateTypesById = { M10: { id: "M10", label: "M10" } as CrateType };
    const m = { partnerId: "P", crateTypeId: "M10" };
    results.push({ name: "filters üres – átmegy", pass: movementMatchesFilters(m, "", "", partnersById, crateTypesById) === true });
  } catch (e: any) {
    results.push({ name: "filters üres – átmegy", pass: false, details: e?.message });
  }

  // movementMatchesFilters – nem létező szűrő érték ne zárjon ki mindent
  try {
    const partnersById = { P: { id: "P", name: "Partner" } as Partner };
    const crateTypesById = { M10: { id: "M10", label: "M10" } as CrateType };
    const m = { partnerId: "P", crateTypeId: "M10" };
    results.push({ name: "filters ismeretlen – ne szűrjön", pass: movementMatchesFilters(m, "NEMLETEZIK", "", partnersById, crateTypesById) === true });
  } catch (e: any) {
    results.push({ name: "filters ismeretlen – ne szűrjön", pass: false, details: e?.message });
  }

  // movementMatchesFilters – konkrét egyezés
  try {
    const partnersById = { P: { id: "P", name: "Partner" } as Partner };
    const crateTypesById = { M10: { id: "M10", label: "M10" } as CrateType };
    const m = { partnerId: "P", crateTypeId: "M10" };
    const pass1 = movementMatchesFilters(m, "P", "", partnersById, crateTypesById) === true;
    const pass2 = movementMatchesFilters(m, "P", "M10", partnersById, crateTypesById) === true;
    const pass3 = movementMatchesFilters(m, "X", "M10", partnersById, crateTypesById) === true; // ismeretlen partner ne zárjon ki
    results.push({ name: "filters egyezés – igazak", pass: pass1 && pass2 && pass3 });
  } catch (e: any) {
    results.push({ name: "filters egyezés – igazak", pass: false, details: e?.message });
  }

  // formatCrateTypeLabel – törölt típus jelölése
  try {
    const map = { M10: { id: "M10", label: "M10" } as CrateType };
    const a = formatCrateTypeLabel(map, "M10");
    const b = formatCrateTypeLabel(map, "DEL");
    results.push({ name: "formatCrateTypeLabel létező", pass: a === "M10", details: a });
    results.push({ name: "formatCrateTypeLabel törölt", pass: b === "DEL (törölt)", details: b });
  } catch (e: any) {
    results.push({ name: "formatCrateTypeLabel teszt", pass: false, details: e?.message });
  }

  return results;
}

function TestsPanel() {
  const tests = useMemo(() => runTests(), []);
  const passed = tests.filter((t) => t.pass).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Beépített tesztek</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-sm mb-2">Összes: {tests.length} • Sikeres: {passed} • Sikertelen: {tests.length - passed}</div>
        <div className="overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Teszt</TableHead>
                <TableHead>Eredmény</TableHead>
                <TableHead>Részletek</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tests.map((t, i) => (
                <TableRow key={i}>
                  <TableCell className="whitespace-nowrap">{t.name}</TableCell>
                  <TableCell>{t.pass ? "OK" : "HIBA"}</TableCell>
                  <TableCell className="max-w-[40rem] truncate" title={t.details}>{t.details}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

export default App;
