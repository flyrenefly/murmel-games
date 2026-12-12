-- Murmel: a subset of Enigma's level Lua API 2 (Enigma 1.10+), on top of the bridge table __M.
-- Constants and semantics follow Enigma's data/api2init.lua and src/lua.cc
-- (Copyright Enigma authors, GPL 2 or later); see docs/SPEC.md, "Lua-Rückrufe".
--
-- The world itself comes from the engine export. The level script runs once in "init" mode
-- to define its functions and globals: world building (wo(...), wo[...] = ..., wo:add,
-- wo:shuffleOxyd, writes to objects) is skipped there, because the export already holds
-- its result. Callbacks later run with full access.

local M = __M
__M = nil

-- Level scripts may reuse global names (e.g. "type"): keep our own references.
local type, pairs, ipairs, tostring, tonumber = type, pairs, ipairs, tostring, tonumber
local setmetatable, getmetatable, rawget, rawset, error, select = setmetatable, getmetatable, rawget, rawset, error, select
local math, string, table = math, string, table

-- Lua 5.1 compatibility (Enigma uses 5.1, Murmel's interpreter is 5.3)
unpack = unpack or table.unpack
table.getn = table.getn or function(t) return #t end
math.mod = math.mod or math.fmod
math.pow = math.pow or function(a, b) return a ^ b end
loadstring = loadstring or load
string.gfind = string.gfind or string.gmatch

local INIT = true

local function unsupported(what)
  error("Murmel kennt " .. what .. " noch nicht", 3)
end

-------------------------------------------------------------------------------
-- positions and position lists
-------------------------------------------------------------------------------

local POS, POLIST, OBJ, GROUP, TILE = {}, {}, {}, {}, {}
POS.__name, POLIST.__name, OBJ.__name, GROUP.__name, TILE.__name = "position", "polist", "object", "group", "tile"

-- libraries name their types in _type (libmap: lib.map.metatable._type = "map")
local function etype_of(v)
  local mt = getmetatable(v)
  return mt and (mt.__name or (type(mt) == "table" and rawget(mt, "_type"))) or type(v)
end

-- Lua 5.1 prints 8.0 as "8", Lua 5.3 as "8.0": keep whole coordinates integers, since
-- level scripts build names from them.
local function whole(v) return math.tointeger(v) or v end
local function newpos(x, y)
  return setmetatable({x = whole(x), y = whole(y)}, POS)
end

local function topos(v)
  local t = etype_of(v)
  if t == "position" then return v end
  if t == "object" then
    if not v._ref then return nil end
    return newpos(M.pos(v._ref))
  end
  if type(v) == "table" and type(v[1]) == "number" then return newpos(v[1], v[2]) end
  return nil
end

POS.__index = function(p, k)
  if k == 1 then return rawget(p, "x") end
  if k == 2 then return rawget(p, "y") end
  if k == "grid" then return newpos(math.floor(p.x), math.floor(p.y)) end
  -- lua.cc xyPosition: pos:xy() – both coordinates (libmap lib.map.set, Styles Change)
  if k == "xy" then return function(q) return q.x, q.y end end
  -- lua.cc existsPosition: pos:exists() – the (rounded down) cell lies inside the level
  if k == "exists" then
    return function(q)
      local w, h = M.size()
      local x, y = math.floor(q.x), math.floor(q.y)
      return x >= 0 and y >= 0 and x < w and y < h
    end
  end
  return nil
end
-- pos:grid() (libmap): p.grid is the grid position, calling it returns that position
POS.__call = function(p) return p end
local function haslist(a, b) return etype_of(a) == "polist" or etype_of(b) == "polist" end
POS.__add = function(a, b)
  if haslist(a, b) then return POLIST.__add(a, b) end
  local p, q = topos(a), topos(b)
  return newpos(p.x + q.x, p.y + q.y)
end
POS.__sub = function(a, b)
  if haslist(a, b) then return POLIST.__sub(a, b) end
  local p, q = topos(a), topos(b)
  return newpos(p.x - q.x, p.y - q.y)
end
POS.__unm = function(a) return newpos(-a.x, -a.y) end
POS.__mul = function(a, b)
  if type(a) == "number" then return newpos(a * b.x, a * b.y) end
  if type(b) == "number" then return newpos(b * a.x, b * a.y) end
  return a.x * b.x + a.y * b.y -- scalar product
end
POS.__div = function(a, b) return newpos(a.x / b, a.y / b) end
POS.__eq = function(a, b) return a.x == b.x and a.y == b.y end
-- lua.cc centerPosition: #pos and #obj give the centre of the cell
POS.__len = function(a)
  local p = topos(a)
  if not p then error("Invalid center position value type", 2) end
  return newpos(math.floor(p.x) + 0.5, math.floor(p.y) + 0.5)
end
POS.__tostring = function(a) return "po(" .. a.x .. ", " .. a.y .. ")" end

local function newpolist(list)
  return setmetatable(list, POLIST)
end
local function aspolist(v)
  local t = etype_of(v)
  if t == "polist" then return v end
  if t == "position" then return newpolist({v}) end
  if t == "group" then
    local l = {}
    for _, o in ipairs(v) do l[#l + 1] = topos(o) end
    return newpolist(l)
  end
  if t == "object" or (type(v) == "table" and type(v[1]) == "number") then return newpolist({topos(v)}) end
  error("keine Positionsliste: " .. t, 3)
end
POLIST.__concat = function(a, b)
  local l = {}
  for _, p in ipairs(aspolist(a)) do l[#l + 1] = p end
  for _, p in ipairs(aspolist(b)) do l[#l + 1] = p end
  return newpolist(l)
end
-- lua.cc addPositionsBase: a position list plus/minus one position (either side). As in
-- Enigma the result is offset + factor · p, so "list - pos" gives pos - p.
local function shiftlist(a, b, factor)
  local list, offset
  if etype_of(a) == "polist" then list, offset = a, topos(b) else list, offset = b, topos(a) end
  local l = {}
  for _, p in ipairs(list) do l[#l + 1] = newpos(offset.x + factor * p.x, offset.y + factor * p.y) end
  return newpolist(l)
end
POLIST.__add = function(a, b) return shiftlist(a, b, 1) end
POLIST.__sub = function(a, b) return shiftlist(a, b, -1) end
POLIST.__mul = function(a, b)
  if type(a) ~= "number" then a, b = b, a end
  local l = {}
  for _, p in ipairs(b) do l[#l + 1] = a * p end
  return newpolist(l)
end
POS.__concat = POLIST.__concat

local function newpo(x, y)
  if type(x) == "number" then return newpos(x, y) end
  local t = etype_of(x)
  if t == "group" then return aspolist(x) end
  local p = topos(x)
  if p then return newpos(p.x, p.y) end
  if type(x) == "table" then
    local l = {}
    for _, v in ipairs(x) do l[#l + 1] = topos(v) end
    return newpolist(l)
  end
  error("po: unbekanntes Argument", 3)
end

-- lua.cc dispatchPositionsReadAccess / WriteAccess: po["name"] is a named position or the position
-- of a named object; a pattern with * or ? gives a position list. po["name"] = pos names a position.
local namedpos = {}
po = setmetatable({}, {
  __name = "positions",
  __call = function(_, x, y) return newpo(x, y) end,
  __index = function(_, name)
    if type(name) ~= "string" and type(name) ~= "number" then error("Positions: key is not a string", 2) end
    name = tostring(name)
    if string.find(name, "[%*%?]") then
      local l = {}
      local pat = "^" .. string.gsub(string.gsub(name, "[%^%$%(%)%%%.%[%]%+%-]", "%%%0"), "[%*%?]", {["*"] = ".*", ["?"] = "."}) .. "$"
      for k, p in pairs(namedpos) do
        if string.find(k, pat) then l[#l + 1] = newpos(p.x, p.y) end
      end
      for _, o in ipairs(no[name]) do l[#l + 1] = topos(o) end
      return newpolist(l)
    end
    local p = namedpos[name]
    if p then return newpos(p.x, p.y) end
    local o = no[name]
    if o._ref then return topos(o) end
    return nil
  end,
  __newindex = function(_, name, p)
    local q = topos(p)
    if not q then error("Position naming: value is not a position", 2) end
    namedpos[tostring(name)] = q
  end,
})

-------------------------------------------------------------------------------
-- attribute values: the bridge transports strings
-------------------------------------------------------------------------------

DEFAULT = setmetatable({}, {__name = "default"})

local OBJECT_REF, OBJECT_LIST = "\1", "\2"
local obj, newgroup
local function decode(s)
  if s == nil then return nil end
  -- objects as values (runtime.ts OBJECT_REF / OBJECT_LIST): "_fellow" = obj, "fellows", "rubbers"
  local first = string.sub(s, 1, 1)
  if first == OBJECT_REF then
    local ref = string.sub(s, 2)
    if string.sub(ref, 1, 2) == "n:" then ref = M.find(string.sub(ref, 3))[1] end
    return obj(ref)
  end
  if first == OBJECT_LIST then
    local l = {}
    for ref in string.gmatch(string.sub(s, 2), "[^,]+") do l[#l + 1] = obj(ref) end
    return newgroup(l)
  end
  if s == "true" then return true end
  if s == "false" then return false end
  local n = tonumber(s)
  if n then return n end
  local x, y = string.match(s, "^(-?[%d.]+),(-?[%d.]+)$")
  if x then return newpos(tonumber(x), tonumber(y)) end
  return s
end

local function num(n)
  if n == math.floor(n) and math.abs(n) < 1e15 then return string.format("%d", n) end
  return tostring(n)
end

local function encode(v)
  if v == nil or v == DEFAULT then return nil end
  local t = etype_of(v)
  if t == "position" then return num(v.x) .. "," .. num(v.y) end
  if t == "object" then return v._ref and M.get(v._ref, "name") or nil end
  if t == "boolean" then return v and "true" or "false" end
  if t == "number" then return num(v) end
  if t == "string" then return v end
  -- a token list (target = {"door#*", "bridge#*"}, action = {"open", "close"}): comma separated
  if t == "table" and #v > 0 then
    local parts = {}
    for i = 1, #v do
      local e = encode(v[i])
      if type(e) ~= "string" or string.find(e, "[,;]") then error("Murmel kann den Wert table nicht speichern", 3) end
      parts[i] = e
    end
    return table.concat(parts, ",")
  end
  error("Murmel kann den Wert " .. t .. " nicht speichern", 3)
end

-------------------------------------------------------------------------------
-- objects and groups
-------------------------------------------------------------------------------

local cache = setmetatable({}, {__mode = "v"})
local NULLOBJ = setmetatable({}, OBJ)

function obj(ref)
  if ref == nil then return NULLOBJ end
  local o = cache[ref]
  if not o then
    o = setmetatable({_ref = ref}, OBJ)
    cache[ref] = o
  end
  return o
end

function newgroup(list)
  return setmetatable(list, GROUP)
end

local function send(o, msg, value)
  -- in init mode the export holds the world; only the timers and counters the init itself made
  -- (importer refs "x:<n>") take messages: The Inferno starts its loadbalancer there
  if not o._ref or (INIT and string.sub(o._ref, 1, 2) ~= "x:") then return nil end
  return decode(M.send(o._ref, msg, encode(value)))
end

local methods = {}
for _, m in ipairs({"open", "close", "toggle", "on", "off", "flip", "turn", "turnback", "orientate", "signal", "grow", "explode", "shovel", "closeall", "shuffle",
    -- fire messages (Floor::message, items): fl(sender):setfire() in Double play, Sanssouci
    "setfire", "forcefire", "stopfire", "heat", "ignite",
    -- PuzzleStone: rotate the line in a direction (libpuzzle shuffles with pull_rotate)
    "pull_rotate", "push_rotate"}) do
  methods[m] = function(self, value) return send(self, m, value) end
end
function methods.message(self, msg, value) return send(self, msg, value) end
-- OxydStone "peepall": in init mode a world flag the renderer reads (flavor e shows all colours)
function methods.peepall(self)
  if INIT then M.setworld("_PeepAll", "true") else return send(self, "peepall") end
end
function methods.exists(self) return self._ref ~= nil and M.exists(self._ref) end
-- Object:set({key = value, …}): several attributes at once
function methods.set(self, t)
  for k, v in pairs(t) do self[k] = v end
  return self
end
-- Object:kind() and Object:is(kind) (KindDescriptor::isKind: the kind or a super kind, here by prefix)
function methods.kind(self)
  if not self._ref then return nil end
  return M.get(self._ref, "kind")
end
function methods.is(self, match)
  local k = methods.kind(self)
  if k == nil or type(match) ~= "string" then return false end
  return k == match or k:sub(1, #match + 1) == match .. "_"
end
function methods.kill(self)
  if INIT or not self._ref then return end
  M.kill(self._ref)
end
-- lua.cc objectSound: obj:sound(name, volume) plays a sound event (data/sound-defaults.lua)
function methods.sound(self, name, volume)
  if INIT or not self._ref or type(name) ~= "string" then return end
  M.sound(name, type(volume) == "number" and volume or 1)
end
-- PuzzleStone "get_cluster": the stones of its fragment (joined by matching connections)
function methods.get_cluster(self)
  local l = {}
  if self._ref then
    for _, r in ipairs(M.cluster(self._ref)) do l[#l + 1] = obj(r) end
  end
  return newgroup(l)
end
-- PuzzleStone "get_adjacents": all puzzle stones of its colour touching it (libpuzzle: the huddles)
function methods.get_adjacents(self)
  local l = {}
  if self._ref then
    for _, r in ipairs(M.cluster(self._ref, true)) do l[#l + 1] = obj(r) end
  end
  return newgroup(l)
end
-- obj:grid() (libmap): the grid position of the object
function methods.grid(self)
  local p = topos(self)
  return p and newpos(math.floor(p.x), math.floor(p.y))
end
function methods.xy(self)
  local p = topos(self)
  return p.x, p.y
end

OBJ.__index = function(o, k)
  if methods[k] then return methods[k] end
  local ref = rawget(o, "_ref")
  if not ref then return nil end
  if k == "x" or k == "y" then return topos(o)[k] end
  return decode(M.get(ref, k))
end
OBJ.__newindex = function(o, k, v)
  if INIT or not o._ref then return end
  -- an object in an own attribute stays an object (Tinker, Tailor: obj1["_fellow"] = obj2)
  if type(k) == "string" and string.sub(k, 1, 1) == "_" and etype_of(v) == "object" then
    M.set(o._ref, k, v._ref and (OBJECT_REF .. v._ref) or nil)
    return
  end
  M.set(o._ref, k, encode(v))
end
OBJ.__eq = function(a, b) return a._ref == b._ref end
-- lua.cc objectExistence: -obj is true when the object exists
OBJ.__unm = function(o) return o._ref ~= nil and M.exists(o._ref) end
-- lua.cc addPositions: object + object/group joins groups, otherwise positions are added
local function objorgroup(v) return etype_of(v) == "object" or etype_of(v) == "group" end
OBJ.__add = function(a, b)
  if objorgroup(a) and objorgroup(b) then return GROUP.__add(a, b) end
  return POS.__add(a, b)
end
OBJ.__sub = function(a, b) return POS.__sub(a, b) end
OBJ.__len = POS.__len
OBJ.__concat = POLIST.__concat
OBJ.__tostring = function(o) return "object " .. tostring(o._ref) end

local function asgroup(v)
  if etype_of(v) == "group" then return v end
  if etype_of(v) == "object" then return newgroup(v._ref and {v} or {}) end
  return newgroup({})
end
GROUP.__add = function(a, b)
  local l, seen = {}, {}
  for _, g in ipairs({asgroup(a), asgroup(b)}) do
    for _, o in ipairs(g) do
      if not seen[o._ref] then
        seen[o._ref] = true
        l[#l + 1] = o
      end
    end
  end
  return newgroup(l)
end
GROUP.__sub = function(a, b)
  local drop, l = {}, {}
  for _, o in ipairs(asgroup(b)) do drop[o._ref] = true end
  for _, o in ipairs(asgroup(a)) do
    if not drop[o._ref] then l[#l + 1] = o end
  end
  return newgroup(l)
end
GROUP.__mul = function(a, b)
  local keep, l = {}, {}
  for _, o in ipairs(asgroup(b)) do keep[o._ref] = true end
  for _, o in ipairs(asgroup(a)) do
    if keep[o._ref] then l[#l + 1] = o end
  end
  return newgroup(l)
end
GROUP.__concat = POLIST.__concat
local gmethods = {}
for m in pairs(methods) do
  gmethods[m] = function(self, ...)
    for _, o in ipairs(self) do methods[m](o, ...) end
  end
end
function gmethods.exists(self) return #self > 0 end
-- group:sub(n) (first n, or the last -n), sub(start, end), sub(start, -count) (Enigma reference "Group Subset")
function gmethods.sub(self, a, b)
  local first, last
  if b == nil then
    if a >= 0 then first, last = 1, a else first, last = #self + a + 1, #self end
  elseif b >= 0 then
    first, last = a, b
  else
    first, last = a, a - b - 1
  end
  local l = {}
  for i = math.max(1, first), math.min(last, #self) do l[#l + 1] = self[i] end
  return newgroup(l)
end
-- lua.cc nearestGroup: the member closest to the object; ties go to the one further south, then east
function gmethods.nearest(self, center)
  local c = topos(center)
  if not c then error("Error: reference object is no longer existing") end
  local best, bd
  for _, o in ipairs(self) do
    local p = topos(o)
    if p then
      local d = (p.x - c.x) ^ 2 + (p.y - c.y) ^ 2
      if not best or d < bd or (d == bd and (p.y > topos(best).y or (p.y == topos(best).y and p.x > topos(best).x))) then
        best, bd = o, d
      end
    end
  end
  return best
end
-- lua.cc shuffleGroup: Fisher-Yates
function gmethods.shuffle(self)
  local l = {table.unpack(self)}
  for i = #l, 2, -1 do
    local j = math.random(1, i)
    l[i], l[j] = l[j], l[i]
  end
  return newgroup(l)
end
-- lua.cc sortGroup: "circular" by angle around the centre, "linear" along a direction,
-- otherwise by name; equal keys keep only the last object (std::map), as in Enigma.
function gmethods.sort(self, mode, dir)
  local keyed, keys = {}, {}
  local function put(k, o)
    if keyed[k] == nil then keys[#keys + 1] = k end
    keyed[k] = o
  end
  if mode == "circular" then
    if #self == 0 then return newgroup({}) end
    local cx, cy = 0, 0
    for _, o in ipairs(self) do
      local p = topos(o)
      cx, cy = cx + p.x, cy + p.y
    end
    cx, cy = cx / #self, cy / #self
    for _, o in ipairs(self) do
      local p = topos(o)
      put(math.atan(p.y - cy, p.x - cx), o)
    end
  elseif mode == "linear" then
    local d = dir and topos(dir)
    if not d then
      if #self < 2 then return newgroup({table.unpack(self)}) end
      d = topos(self[2]) - topos(self[1])
    end
    local len = math.sqrt(d.x * d.x + d.y * d.y)
    local l = {}
    for i, o in ipairs(self) do
      local p = topos(o)
      l[i] = {(p.x * d.x + p.y * d.y) / len, i, o}
    end
    table.sort(l, function(a, b) return a[1] < b[1] or (a[1] == b[1] and a[2] < b[2]) end)
    local r = {}
    for i, e in ipairs(l) do r[i] = e[3] end
    return newgroup(r)
  else
    for _, o in ipairs(self) do put(tostring(o.name), o) end
  end
  table.sort(keys)
  local r = {}
  for i, k in ipairs(keys) do r[i] = keyed[k] end
  return newgroup(r)
end
-- lua.cc dispatchGroupReadAccess: g[-1] counts backwards, g[obj] is its index,
-- an unknown name sends that message to every member (groupDirectMessage).
GROUP.__index = function(g, k)
  if type(k) == "number" then
    -- (nil rather than a null object outside the group: ipairs in Lua 5.3 reads through __index)
    if k < 0 then return rawget(g, #g + 1 + k) end
    return nil
  end
  if type(k) == "string" then
    if gmethods[k] then return gmethods[k] end
    return function(self, value)
      for _, o in ipairs(self) do send(o, k, value) end
    end
  end
  if etype_of(k) == "object" then
    for i, o in ipairs(g) do
      if o._ref == k._ref then return i end
    end
  end
  return nil
end
-- for obj in group do … end (Lua 5.1 generic for calls the group as iterator)
GROUP.__call = function(g, _, prev)
  if prev == nil then return rawget(g, 1) end
  for i, o in ipairs(g) do
    if o == prev then return rawget(g, i + 1) end
  end
  return nil
end
GROUP.__newindex = function(g, k, v)
  if type(k) == "number" then return rawset(g, k, v) end
  for _, o in ipairs(g) do o[k] = v end
end

function grp(...)
  local args = {...}
  if #args == 1 and type(args[1]) == "table" and etype_of(args[1]) == "table" then args = args[1] end
  local l = {}
  for _, o in ipairs(args) do
    if etype_of(o) == "object" and o._ref then l[#l + 1] = o end
  end
  return newgroup(l) + newgroup({})
end

-- st/it/fl: the stone, item or floor at a position, of an object, or for each of a list
local function layer(name)
  return function(x, y)
    if type(x) == "number" then return obj(M.at(name, math.floor(x), math.floor(y))) end
    local t = etype_of(x)
    if t == "group" or t == "polist" or (t == "table" and type(x[1]) == "table") then
      local l = {}
      for _, v in ipairs(t == "group" and x or aspolist(t == "table" and po(x) or x)) do
        local p = topos(v)
        local o = obj(M.at(name, math.floor(p.x), math.floor(p.y)))
        if o._ref then l[#l + 1] = o end
      end
      return newgroup(l) + newgroup({})
    end
    local p = topos(x)
    if not p then return NULLOBJ end
    return obj(M.at(name, math.floor(p.x), math.floor(p.y)))
  end
end
st, it, fl = layer("st"), layer("it"), layer("fl")

-- no["name"]: named object; a pattern with * or ? gives a group
no = setmetatable({}, {
  __index = function(_, name)
    local refs = M.find(name)
    if string.find(name, "[%*%?]") then
      local l = {}
      for _, r in ipairs(refs) do l[#l + 1] = obj(r) end
      return newgroup(l)
    end
    return obj(refs[1])
  end,
  __newindex = function() unsupported("Zuweisungen an no[]") end,
})

-------------------------------------------------------------------------------
-- tiles and the world
-------------------------------------------------------------------------------

local function astile(v)
  local t = etype_of(v)
  if t == "tile" then return v end
  if t == "table" then return setmetatable({v}, TILE) end
  error("keine Kachel: " .. t, 3)
end
TILE.__concat = function(a, b)
  local l = {}
  for _, d in ipairs(astile(a)) do l[#l + 1] = d end
  for _, d in ipairs(astile(b)) do l[#l + 1] = d end
  return setmetatable(l, TILE)
end
-- lua.cc tileDeclaration: tile:_declaration() is a deep copy of its declarations
local function deepcopy(v)
  if type(v) ~= "table" then return v end
  local c = {}
  for k, x in pairs(v) do c[k] = deepcopy(x) end
  return c
end
TILE.__index = {
  _declaration = function(t)
    local l = {}
    for i, d in ipairs(t) do l[i] = deepcopy(d) end
    return l
  end,
}

ti = setmetatable({}, {
  __name = "tiles",
  -- attributes travel as text, decode() makes "9" a number: the tile of that name (Cross Mail: ti[sender._pipe])
  __index = function(t, k) if type(k) == "number" then return rawget(t, num(k)) end end,
  __newindex = function(t, k, v) rawset(t, k, astile(v)) end,
  __call = function(_, v) return astile(v) end,
})

-- attributes of a declaration {kind, [name], key = value …} as key, value, key, value …
local function declargs(d)
  local args = {}
  local name = type(d[2]) == "string" and d[2] or d.name
  if name then
    args[#args + 1] = "name"
    args[#args + 1] = name
  end
  for k, v in pairs(d) do
    if type(k) == "string" and k ~= "name" then
      args[#args + 1] = k
      args[#args + 1] = encode(v)
    end
  end
  return args
end

local function settile(p, tile)
  local x, y = math.floor(p.x), math.floor(p.y)
  for _, d in ipairs(astile(tile)) do
    local kind = d[1]
    -- lua.cc setObjectByTable: "nil" sets nothing (ti["x"] = cond(easy, {"nil"}, …), The Inferno)
    if kind == "nil" then
    -- (only where the host makes actors during play; the Enigma upload builds its world through settile)
    elseif type(kind) == "string" and string.match(kind, "^#?ac_") and M.canaddactor() then
      -- lua.cc setObjectByTable: an actor at the exact position ("#": the cell centre), moved by
      -- the numbers in entries 2 and 3
      local ax, ay = p.x, p.y
      if string.sub(kind, 1, 1) == "#" then ax, ay, kind = x + 0.5, y + 0.5, string.sub(kind, 2) end
      if type(d[2]) == "number" then ax = ax + d[2] end
      if type(d[3]) == "number" then ay = ay + d[3] end
      M.addactor(ax, ay, kind, table.unpack(declargs(d)))
    else
      M.settile(x, y, kind, table.unpack(declargs(d)))
    end
  end
end

local wmethods = {}
-- wo:add({"ot_timer", …}): other objects are not in the export; in init mode the host records them
-- an object reference for the host: an object's ref or the first object of that name
local function refof(v)
  if type(v) == "table" then return v._ref end
  if type(v) == "string" then return (M.find(v) or {})[1] end
  return nil
end

function wmethods.add(_, a, b)
  if not INIT then
    -- during play: an item into a player's inventory, a timer or counter, or a rubber band
    -- (a tile of several items – {"it_coin_s"} .. ti{"it_coffee"}, The Inferno – adds each in turn)
    if type(a) == "number" and type(b) == "table" and (type(b[1]) == "string" or etype_of(b) == "tile") then
      for _, d in ipairs(astile(b)) do
        local k = d[1]
        -- a pipe piece keeps its connections in the kind (it_pipe_ns …)
        if k == "it_pipe" and type(d.connections) == "string" and d.connections ~= "" then k = "it_pipe_" .. d.connections end
        -- a document carries its text: Murmel shows it at once, as when one is picked up
        if type(k) == "string" then M.addinventory(a, k, k == "it_document" and d.text or nil) end
      end
      return
    end
    local d = b or a
    -- a timer or counter gadget (TimerGadget, CounterGadget): an object without a cell
    if type(d) == "table" and (d[1] == "ot_timer" or d[1] == "ot_counter") then
      M.addobject(d[1], table.unpack(declargs(d)))
      return
    end
    -- a wire between two stones (WireStone fellows): impulses travel along; named ones Lua can find
    if type(d) == "table" and d[1] == "ot_wire" then
      M.addwire(refof(d.anchor1), refof(d.anchor2), d.name or d[2])
      return
    end
    if type(d) == "table" and d[1] == "ot_rubberband" then
      M.addrubber(refof(d.anchor1), refof(d.anchor2), d.strength, d.length, d.threshold, d.min, d.max)
      return
    end
    unsupported("wo:add")
  end
  local d = b or a
  if type(d) == "table" and type(d[1]) == "string" then
    M.add(d[1], table.unpack(declargs(d)))
  end
end
-- lua.cc evaluateKey: a resolver is the tile table (ti), a function (key, x, y) or a resolver
-- context {implementation, finalizer, subresolver, …} whose implementation gets this evaluator.
local function rawevaluate(resolver, key, x, y)
  if etype_of(resolver) == "tiles" then return rawget(resolver, key) end
  if type(resolver) == "function" then return resolver(key, x, y) end
  if type(resolver) == "table" and type(rawget(resolver, 1)) == "function" then
    return resolver[1](resolver, rawevaluate, key, x, y)
  end
  -- plain tables of tiles (some levels keep their own)
  if type(resolver) == "table" then return resolver[key] end
  error("Resolver mit falschem Typ", 3)
end
local function evaluate(resolver, key, x, y)
  local tile = rawevaluate(resolver, key, x or 0, y or 0)
  if tile == nil then error("Murmel kennt die Kachel '" .. tostring(key) .. "' nicht", 3) end
  return tile
end

-- a resolver chain with a maze of lib/libmaze or a railway of lib/libtrain: they find their cells by the
-- map's keys, so in init mode the map is read for them too (no tiles set)
local function hasmaze(context)
  while type(context) == "table" and etype_of(context) ~= "tiles" do
    local impl = rawget(context, 1)
    if impl ~= nil and (impl == rawget(res, "maze_implementation") or impl == rawget(res, "train_implementation")) then return true end
    context = rawget(context, 3)
  end
  return false
end

-- api2init.lua drawMap: call the resolvers' finalizers from bottom to top
-- (in init mode libpuzzle's finalizer only forgets its stones: the export holds them already shuffled)
local function finalizeResolvers(context)
  if type(context) == "table" and etype_of(context) ~= "tiles" then
    finalizeResolvers(rawget(context, 3))
    local finalizer = rawget(context, 2)
    if INIT and finalizer ~= nil and finalizer == rawget(res, "puzzle_finalization") then
      context[5] = {}
    elseif type(finalizer) == "function" then finalizer(context) end
  end
end

-- api2init.lua drawMap during play (in init mode the export holds the world: only a maze or railway reads
-- the map and finalizes – libtrain's timers, Enigmas wildcat), with read directions and maps from wo:newMap.
function wmethods.drawMap(_, resolver, anchor, arg3, arg4, arg5)
  local readonly = INIT
  if INIT and not hasmaze(resolver) then return end
  local origin = topos(anchor)
  local ignore, map, readdir
  if etype_of(arg3) == "map" then
    map, ignore, readdir = arg3, arg3.defaultkey, arg4 or MAP_IDENT
  else
    if type(arg3) ~= "string" or type(arg4) ~= "table" then unsupported("wo:drawMap mit dieser Karte") end
    ignore, map, readdir = arg3, arg4, arg5 or MAP_IDENT
  end
  if readdir == 0 then readdir = MAP_IDENT end
  local len = string.len(ignore)
  local w, h = 0, #map
  for y = 1, h do w = math.max(w, string.len(map[y]) // len) end
  local function rot(x, y)
    if readdir == MAP_IDENT then return x, y end
    if readdir == MAP_ROT_CW then return h + 1 - y, x end
    if readdir == MAP_ROT_180 then return w + 1 - x, h + 1 - y end
    if readdir == MAP_ROT_CCW then return y, w + 1 - x end
    if readdir == MAP_FLIP_HORIZONTAL then return w + 1 - x, y end
    if readdir == MAP_FLIP_VERTICAL then return x, h + 1 - y end
    if readdir == MAP_FLIP_SLASH then return y, x end
    if readdir == MAP_FLIP_BACKSLASH then return h + 1 - y, w + 1 - x end
    unsupported("diese Leserichtung")
  end
  for y = 1, h do
    local line = map[y]
    for x = 1, string.len(line) // len do
      local key = string.sub(line, len * (x - 1) + 1, len * x)
      if key ~= ignore then
        local rx, ry = rot(x, y)
        local px, py = origin.x - 1 + rx, origin.y - 1 + ry
        local tile = evaluate(resolver, key, math.floor(px), math.floor(py))
        if not readonly then settile(newpos(px, py), tile) end
      end
    end
  end
  finalizeResolvers(resolver)
end

-- api2init.lua wo:_evaluate(resolver, key, x, y): the tile a resolver makes of a key (libtrain)
function wmethods._evaluate(_, resolver, key, x, y)
  return evaluate(resolver, key, x, y)
end

local function rectargs(arg1, arg2, arg3, arg4, arg5)
  local origin = topos(arg1)
  local dest, tile, resolver
  if type(arg2) == "number" then
    dest = newpos(origin.x + arg2 - 1, origin.y + arg3 - 1)
    tile, resolver = arg4, arg5
  else
    dest, tile, resolver = topos(arg2), arg3, arg4
  end
  if type(tile) == "string" then tile = evaluate(resolver, tile) end
  return origin, dest, tile
end

function wmethods.drawRect(_, ...)
  if INIT then return end
  local origin, dest, tile = rectargs(...)
  for y = origin.y, dest.y do
    for x = origin.x, dest.x do settile(newpos(x, y), tile) end
  end
end

function wmethods.drawBorder(_, ...)
  if INIT then return end
  local origin, dest, tile = rectargs(...)
  for x = origin.x, dest.x do
    settile(newpos(x, origin.y), tile)
    if origin.y ~= dest.y then settile(newpos(x, dest.y), tile) end
  end
  for y = origin.y + 1, dest.y - 1 do
    settile(newpos(origin.x, y), tile)
    if origin.x ~= dest.x then settile(newpos(dest.x, y), tile) end
  end
end

-- wo:fl(pos), wo:st(pos), wo:it(pos): the object of that layer at a position
function wmethods.fl(_, p) return fl(p) end
function wmethods.st(_, p) return st(p) end
function wmethods.it(_, p) return it(p) end

function wmethods.world()
  if not INIT then unsupported("wo:world") end
end
-- wo:_register(name, f) (libmap registers wo:newMap): f(world, …) becomes a world method
function wmethods._register(_, name, f)
  wmethods[name] = f
end
-- wo:shuffleOxyd() during play (Oxyd stones made by Lua get their colours here); in init mode
-- the export already holds the colours.
function wmethods.shuffleOxyd()
  if not INIT then M.shuffleoxyd() end
end

-------------------------------------------------------------------------------
-- maps (libmap subset: wo:newMap, map ^ transformation, transformation * transformation)
-------------------------------------------------------------------------------

local MAPTRANS = {__name = "maptransformation"}
MAP_IDENT = setmetatable({index = 1}, MAPTRANS)
MAP_ROT_CW = setmetatable({index = 2}, MAPTRANS)
MAP_ROT_180 = setmetatable({index = 3}, MAPTRANS)
MAP_ROT_CCW = setmetatable({index = 4}, MAPTRANS)
MAP_FLIP_BACKSLASH = setmetatable({index = 5}, MAPTRANS)
MAP_FLIP_HORIZONTAL = setmetatable({index = 6}, MAPTRANS)
MAP_FLIP_SLASH = setmetatable({index = 7}, MAPTRANS)
MAP_FLIP_VERTICAL = setmetatable({index = 8}, MAPTRANS)
MAP_COUNT = 8
MAP_ALL = {MAP_IDENT, MAP_ROT_CW, MAP_ROT_180, MAP_ROT_CCW, MAP_FLIP_BACKSLASH,
           MAP_FLIP_HORIZONTAL, MAP_FLIP_SLASH, MAP_FLIP_VERTICAL}
-- libmap transformation_compose / _power / _inverse
local COMPOSE = {{1, 2, 3, 4, 5, 6, 7, 8}, {2, 3, 4, 1, 6, 7, 8, 5}, {3, 4, 1, 2, 7, 8, 5, 6}, {4, 1, 2, 3, 8, 5, 6, 7},
                 {5, 8, 7, 6, 1, 4, 3, 2}, {6, 5, 8, 7, 2, 1, 4, 3}, {7, 6, 5, 8, 3, 2, 1, 4}, {8, 7, 6, 5, 4, 3, 2, 1}}
MAPTRANS.__mul = function(x, y) return MAP_ALL[COMPOSE[x.index][y.index]] end
MAPTRANS.__pow = function(x, y)
  if type(y) ~= "number" then return x * y end
  local r = MAP_IDENT
  for _ = 1, y % 4 do r = r * x end
  return r
end
MAPTRANS.__unm = function(x) return MAP_ALL[({1, 4, 3, 2, 5, 6, 7, 8})[x.index]] end

local MAP = {__name = "map"}
local function newmap(defaultkey, rows)
  local kl = string.len(defaultkey)
  local m, width, height = {}, 0, 0
  for k, line in pairs(rows) do
    if type(k) == "number" and k == math.floor(k) and k > 0 then
      height = math.max(height, k)
      if string.len(line) % kl ~= 0 then error("newMap: Line " .. k .. " doesn't fit to key length (" .. kl .. ").", 3) end
      width = math.max(width, string.len(line) // kl)
      m[k] = line
    end
  end
  for y = 1, height do
    m[y] = (m[y] or "")
    m[y] = m[y] .. string.rep(defaultkey, width - string.len(m[y]) // kl)
  end
  m.__width, m.__height, m.__defaultkey, m.__keylength = whole(width), whole(height), defaultkey, kl
  return setmetatable(m, MAP)
end
-- libmap get: map.width/height/defaultkey/keylength, map[y] the line, map[{x, y}] the key (0-based)
MAP.__index = function(m, k)
  if k == "width" or k == "height" or k == "defaultkey" or k == "keylength" then return rawget(m, "__" .. k) end
  local p = type(k) == "table" and topos(k)
  if p then
    local kl = rawget(m, "__keylength")
    local line = rawget(m, p.y + 1)
    if not line or p.x < 0 or p.x >= rawget(m, "__width") then return rawget(m, "__defaultkey") end
    return string.sub(line, p.x * kl + 1, (p.x + 1) * kl)
  end
  return nil
end
-- libmap transform: map ^ transformation
MAP.__pow = function(map, op)
  local w, h = map.width, map.height
  local function rot(x, y)
    if op == MAP_IDENT then return x, y end
    if op == MAP_ROT_CW then return y, h - 1 - x end
    if op == MAP_ROT_180 then return w - 1 - x, h - 1 - y end
    if op == MAP_ROT_CCW then return w - 1 - y, x end
    if op == MAP_FLIP_HORIZONTAL then return w - 1 - x, y end
    if op == MAP_FLIP_VERTICAL then return x, h - 1 - y end
    if op == MAP_FLIP_SLASH then return y, x end
    if op == MAP_FLIP_BACKSLASH then return w - 1 - y, h - 1 - x end
    error("keine Kartentransformation", 3)
  end
  local nw, nh = w, h
  if op == MAP_ROT_CW or op == MAP_ROT_CCW or op == MAP_FLIP_SLASH or op == MAP_FLIP_BACKSLASH then nw, nh = h, w end
  local result = {}
  for y = 1, nh do
    local line = ""
    for x = 1, nw do
      local rx, ry = rot(x - 1, y - 1)
      line = line .. map[{rx, ry}]
    end
    result[y] = line
  end
  return newmap(map.defaultkey, result)
end

function wmethods.newMap(_, defaultkey, arg1, arg2)
  if type(defaultkey) ~= "string" or defaultkey == "" then error("wo:newMap: default key", 2) end
  if type(arg1) == "table" and arg2 == nil then return newmap(defaultkey, arg1) end
  if type(arg1) == "number" and type(arg2) == "number" then
    local rows = {}
    for y = 1, arg2 do rows[y] = string.rep(defaultkey, arg1) end
    return newmap(defaultkey, rows)
  end
  if arg1 == nil and arg2 == nil then return newmap(defaultkey, {defaultkey}) end
  error("wo:newMap: Syntax error. Can't understand arguments.", 2)
end

-- libmath: lib.math.permutation(n) – the numbers 1..n in random order
lib = lib or {}
lib.math = lib.math or {}
function lib.math.permutation(n)
  local p = {}
  for i = 1, n do p[i] = i end
  for i = n, 2, -1 do
    local j = math.random(1, i)
    p[i], p[j] = p[j], p[i]
  end
  return p
end

-- api2init.lua: random = math.random
random = math.random
-- lua.cc RegisterFuncs: the table enigma holds random also in API 2 (Panic Room: enigma.random(3, 12));
-- api1.lua replaces the table for old levels
enigma = {random = function(...) return random(...) end}

wo = setmetatable({}, {
  __index = function(_, k)
    if wmethods[k] then return wmethods[k] end
    if k == "IsDifficult" then return true end
    return decode(M.world(k))
  end,
  __newindex = function(_, k, v)
    if type(k) == "string" then
      -- world attributes also count in init mode: the export does not hold them
      M.setworld(k, encode(v))
      return
    end
    if INIT then return end
    local t = etype_of(k)
    if t == "group" then
      for _, o in ipairs(k) do settile(topos(o), v) end
    elseif t == "polist" then
      for _, p in ipairs(k) do settile(p, v) end
    else
      local p = topos(k)
      if p then settile(p, v) end
    end
  end,
  __call = function(_, resolver, ...)
    if not INIT then unsupported("wo() während des Spiels") end
    -- importer: the named tiles of the world building (the init may overwrite them itself: Symopal)
    local default, map = ...
    -- (a maze of lib/libmaze finds its cells by their keys: it needs the map read, too – Inverse Maze II)
    local mapwanted = M.mapwanted()
    if (mapwanted or hasmaze(resolver)) and type(default) == "string" and type(map) == "table" then
      local len = math.max(1, string.len(default))
      for y = 1, #map do
        for x = 1, string.len(map[y]) // len do
          local ok, tile = pcall(evaluate, resolver, string.sub(map[y], len * (x - 1) + 1, len * x), x - 1, y - 1)
          if ok and tile and mapwanted then
            for _, d in ipairs(astile(tile)) do
              local name = type(d[2]) == "string" and d[2] or d.name
              if type(d[1]) == "string" and type(name) == "string" then M.maptile(x - 1, y - 1, d[1], name) end
            end
          end
        end
      end
    end
    -- the export holds the world; the resolvers' finalizers still run (res.pento keeps its areas)
    finalizeResolvers(resolver)
    return M.size()
  end,
})

-- Resolvers only matter for world building, which the export already did: unknown ones
-- (res.maze, res.puzzle …) just pass their argument on. Real ones (api2init.lua): res.autotile,
-- and those of the libraries Murmel loads (libpento).
res = setmetatable({}, {__index = function() return function(r) return r end end})
res.metatable = {__name = "resolver", _type = "resolver", _resolver = true}

function is_resolver(resolver)
  local t = etype_of(resolver)
  return t == "tiles" or t == "function" or t == "resolver" or
    (type(resolver) == "table" and getmetatable(resolver) ~= nil and getmetatable(resolver)._resolver == true)
end

-- api2init.lua assert_bool / assert_type
function assert_bool(bool, message, level)
  if not bool then
    if type(message) == "string" and message ~= "" then error(message, (level or 1) + 1) end
    error("Anonymous assertion failed.", (level or 1) + 1)
  end
end

function assert_type(object, objname, level, ...)
  local conditions = {...}
  local t = etype(object)
  for _, c in ipairs(conditions) do
    if c == t
      or (c == "integer" and type(object) == "number" and math.ceil(object) == object)
      or (c == "positive" and type(object) == "number" and object > 0)
      or (c == "non-negative" and type(object) == "number" and object >= 0)
      or (c == "natural" and type(object) == "number" and math.ceil(object) == object and object >= 0)
      or (c == "positive integer" and type(object) == "number" and math.ceil(object) == object and object > 0)
      or (c == "non-empty string" and type(object) == "string" and object ~= "")
      or (c == "any table" and type(object) == "table")
      or (c == "valid object" and t == "object" and -object)
      or (c == "table" and t == "tile") then
      return
    end
  end
  error("Wrong type for " .. tostring(objname) .. ", is " .. t .. ".", (level or 1) + 1)
end

-- api2init.lua res.autotile: keys of a range or with a prefix get tiles made from a template,
-- "%%" in its strings replaced by the key's number or suffix.
function res.autotile_newtile(context, evaluator, key, x, y, template, substitution)
  local decl = template:_declaration()
  local result
  for _, tile in ipairs(decl) do
    local add
    if type(tile) == "string" then
      add = evaluator(context[3], (string.gsub(tile, "%%%%", substitution)), x, y)
    else
      local at = {}
      for k, val in pairs(tile) do
        if type(val) == "string" then
          at[k] = (string.gsub(val, "%%%%", "%%" .. substitution))
        elseif type(val) == "table" then
          local tt = {}
          for j, token in ipairs(val) do
            tt[j] = type(token) == "string" and (string.gsub(token, "%%%%", "%%" .. substitution)) or token
          end
          at[k] = tt
        else
          at[k] = val
        end
      end
      add = ti(at)
    end
    if result == nil then result = astile(add) else result = result .. add end
  end
  ti[key] = result
end

function res.autotile_implementation(context, evaluator, key, x, y)
  for _, rule in ipairs(context[4]) do
    if #rule >= 3 then
      local first = string.byte(rule[1], #rule[1])
      local last = string.byte(rule[2], #rule[2])
      local candidate = string.byte(key, #key)
      local offset = rule[4] or 1
      if #rule[1] == #key and string.sub(key, 1, -2) == string.sub(rule[1], 1, -2) and first <= candidate and candidate <= last then
        local tile = evaluator(context[3], key, x, y)
        if tile ~= nil then return tile end
        res.autotile_newtile(context, evaluator, key, x, y, ti[rule[3]], candidate - first + offset)
        return ti[key]
      end
    elseif string.find(key, rule[1], 1, true) == 1 then
      local tile = evaluator(context[3], key, x, y)
      if tile ~= nil then return tile end
      res.autotile_newtile(context, evaluator, key, x, y, ti[rule[2]], string.sub(key, #rule[1] + 1))
      return ti[key]
    end
  end
  return evaluator(context[3], key, x, y)
end

function res.autotile(subresolver, ...)
  assert_bool(is_resolver(subresolver), "res.autotile first argument (subresolver)", 2)
  local args = {...}
  for i, rule in ipairs(args) do
    assert_type(rule, "res.autotile argument " .. (i + 1), 2, "table")
    assert_bool(#rule >= 2 and #rule <= 4, "res.autotile rule " .. i .. " has wrong number of arguments (must be 2, 3, or 4).", 2)
    assert_bool(rawget(ti, rule[#rule >= 3 and 3 or 2]), "res.autotile: Missing template tile '" .. tostring(rule[#rule >= 3 and 3 or 2]) .. "'", 2)
  end
  return setmetatable({res.autotile_implementation, nil, subresolver, args}, res.metatable)
end

-- api2init.lua res.random: hit keys become a randomly chosen replacement key (by frequency),
-- optionally on top of a superkey's tile. Callbacks redraw floors with it (wo:drawRect).
function res.random_implementation(context, evaluator, key, x, y)
  for _, hit in ipairs(context[4]) do
    if key == hit[1] then
      local super = nil
      if hit[2] ~= nil then super = evaluator(context[3], hit[2], x, y) end
      local r = math.random() * context[6]
      local i = 1
      local s = context[5][i][2]
      while s < r and context[5][i + 1] do
        i = i + 1
        s = s + context[5][i][2]
      end
      local replacement = evaluator(context[3], context[5][i][1], x, y)
      if super == nil then return replacement end
      return astile(super) .. replacement
    end
  end
  return evaluator(context[3], key, x, y)
end

-- api2init.lua res.composer: a key the subresolver lacks is built from its characters, character i
-- standing in a key of spaces (sequence: which characters go together, default "123456789")
function res.composer_implementation(context, evaluator, key, x, y)
  local tile = evaluator(context[3], key, x, y)
  if tile ~= nil then return tile end
  local sequence = context[4] or "123456789"
  for i = 1, #key do
    local subkey = ""
    local ic = "" .. i
    for j = 1, #key do
      subkey = subkey .. (sequence:sub(j, j) == ic and key:sub(j, j) or " ")
    end
    if subkey ~= string.rep(" ", #key) then
      local subtile = evaluator(context[3], subkey, x, y)
      if subtile == nil then return nil end
      tile = tile == nil and subtile or tile .. subtile
    end
  end
  return tile
end

function res.composer(subresolver, sequence)
  assert_bool(is_resolver(subresolver), "res.composer first argument (subresolver)", 2)
  return setmetatable({res.composer_implementation, nil, subresolver, sequence}, res.metatable)
end

function res.random(subresolver, hits, replacements)
  assert_bool(is_resolver(subresolver), "res.random first argument (subresolver)", 2)
  assert_type(hits, "res.random second argument (hits)", 2, "non-empty string", "table")
  assert_type(replacements, "res.random third argument (replacements)", 2, "string", "table")
  local hit_table = {}
  if type(hits) == "string" then
    hit_table[1] = {hits, nil}
  else
    for i, v in ipairs(hits) do hit_table[i] = type(v) == "string" and {v, nil} or v end
  end
  local repl_table = {}
  if type(replacements) == "string" then
    repl_table[1] = {replacements, 1}
  else
    for i, v in ipairs(replacements) do repl_table[i] = type(v) == "string" and {v, 1} or v end
  end
  local sum = 0
  for _, v in ipairs(repl_table) do sum = sum + v[2] end
  return setmetatable({res.random_implementation, nil, subresolver, hit_table, repl_table, sum}, res.metatable)
end

function cond(condition, iftrue, iffalse)
  if condition then return iftrue end
  return iffalse
end

function etype(v)
  if v == nil then return "nil" end
  local t = etype_of(v)
  if t == "object" then return v._ref and "object" or "nil" end
  return t
end
-- lua.cc usertype: the Enigma type of a value (position, object, group, polist …)
function usertype(v)
  return etype(v)
end

-------------------------------------------------------------------------------
-- constants (api2init.lua)
-------------------------------------------------------------------------------

OFF, ON, CLOSED, OPEN, IDLE, ACTIVE, INACTIVE, OXYDPAIR = 0, 1, 0, 1, 0, 1, 2, 2
LIGHT, MEDIUM, DARK, FLOODING, INVISIBLE, SMALL, LARGE = 0, 1, 2, 1, -1, 0, 2
YIN, YANG, EMPTY, FULL, BROKEN, BREAKING, CW, CCW = 0, 1, 0, 2, 1, 2, 0, 1
-- it_glasses spots (api2init.lua)
SPOT_NOTHING, SPOT_DEATH, SPOT_HOLLOW, SPOT_ACTORIMPULSE, SPOT_SENSOR, SPOT_LIGHTPASSENGER, SPOT_TRAP = 0, 1, 2, 4, 8, 16, 32
BLACK, WHITE, GLASS, BLUE, YELLOW, NOCOLOR = 0, 1, 2, 3, 4, nil
OXYD_BLUE, OXYD_RED, OXYD_GREEN, OXYD_YELLOW, OXYD_CYAN, OXYD_PURPLE = 0, 1, 2, 3, 4, 5
OXYD_WHITE, OXYD_BLACK, OXYD_GRAY, OXYD_ORANGE, OXYD_PINE, OXYD_BROWN = 6, 7, 8, 9, 10, 11
OXYD_AUTO, OXYD_FAKE, OXYD_QUAKE, OXYD_BOLD = -1, -2, -3, -4
RANDOMDIR, NODIR, WEST, SOUTH, EAST, NORTH = -2, -1, 0, 1, 2, 3
NORTHWEST, SOUTHWEST, SOUTHEAST, NORTHEAST = 4, 5, 6, 7
BACKSLASH, HORIZONTAL, SLASH, VERTICAL = 0, 1, 2, 3
ORIGIN, N, E, S, W = po(0, 0), po(0, -1), po(1, 0), po(0, 1), po(-1, 0)
NE, NW, SE, SW = N + E, N + W, S + E, S + W
NNE, ENE, ESE, SSE, SSW, WSW, WNW, NNW = N + NE, E + NE, E + SE, S + SE, S + SW, W + SW, W + NW, N + NW
NEIGHBORS_4 = W .. S .. E .. N
NEIGHBORS_8 = NEIGHBORS_4 .. NW .. SW .. SE .. NE
NEIGHBORS_CHESS = NNE .. ENE .. ESE .. SSE .. SSW .. WSW .. WNW .. NNW
ORI2DIR = {[WEST] = W, [SOUTH] = S, [EAST] = E, [NORTH] = N, [NODIR] = ORIGIN,
           [NORTHWEST] = NW, [SOUTHWEST] = SW, [SOUTHEAST] = SE, [NORTHEAST] = NE}
DISPENSABLE, INDISPENSABLE, PERKIND = 0, 1, 2
-- api2init.lua: actor controllers
CTRL_NONE, CTRL_YIN, CTRL_YANG, CTRL_YINYANG = 0, 1, 2, 3
MEDITATION_CALDERA, MEDITATION_HOLLOW, MEDITATION_DENT = -3, -2, -1
MEDITATION_BUMP, MEDITATION_HILL, MEDITATION_VOLCANO = 1, 2, 3
AUTOLENGTH = -1
SUBSOIL_ABYSS, SUBSOIL_WATER, SUBSOIL_AUTO = 0, 1, 2
FOLLOW_NO, FOLLOW_SCROLL, FOLLOW_FLIP = 0, 1, 2
FOLLOW_FULLSCREEN, FOLLOW_HALFSCREEN = po(19, 12), po(9.5, 6)

-------------------------------------------------------------------------------
-- entry points for the host
-------------------------------------------------------------------------------

function __endinit()
  INIT = false
end

-- For the importer: the declarations of ti[key] (wo["FallenPuzzle"] = "=key" → enigma.settile)
function __describetile(key)
  local t = rawget(ti, key)
  if not t then return end
  for _, d in ipairs(t) do M.add("tile:" .. tostring(d[1]), table.unpack(declargs(d))) end
end

-- SurpriseItem::on_drop with a selection "=key": enigma.settile(key, pos), api2init.lua: wo[pos] = ti[key]
-- (Nabokos: the dice become ti["Z"], a blocker that closes into a wall, and st_nil)
function __settile(key, x, y)
  local t = rawget(ti, key)
  if t then settile(po(x, y), t) end
end

-- Object::performAction → lua::CallFunc(name, value, sender)
-- lua::CallFunc also resolves dotted names ("pento.next": a function in a table)
local function lookup(name)
  local v = _G
  for part in string.gmatch(name, "[^%.]+") do
    if type(v) ~= "table" then return nil end
    v = v[part]
  end
  return v
end

function __callback(name, value, ref, valueref)
  local f = lookup(name)
  if type(f) ~= "function" then return end
  -- an object as value (Sensor::actor_enter → performAction(actor))
  if valueref then value = obj(valueref) end
  f(value, obj(ref))
end

-- For the importer: whether a target names a Lua function after the init (also "pento.next")
function __isfunction(name)
  return type(lookup(name)) == "function"
end
-- Internals for the API 1 layer (api1.lua), which takes this table and clears it.
__api = {M = M, obj = obj, NULLOBJ = NULLOBJ, encode = encode, decode = decode, topos = topos,
  isinit = function() return INIT end}
