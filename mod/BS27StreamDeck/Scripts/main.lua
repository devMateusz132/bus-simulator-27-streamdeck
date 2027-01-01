-- BS27StreamDeck: most między Bus Simulator 27 a pluginem Stream Deck.
--
-- Gra -> plugin:  %LOCALAPPDATA%\BusSimulator27\Saved\StreamDeck_state.json
--                 (przy każdej zmianie, a bez zmian co sekundę jako znak życia)
-- Plugin -> gra:  %LOCALAPPDATA%\BusSimulator27\Saved\StreamDeck_cmd.txt
--                 jedna linia to jedno polecenie: <czas ms> <press|down|up> <nazwa>
--                 albo <czas ms> led <tekst w UTF-8 zapisany szesnastkowo, "0" przywraca automatyczny>
--
-- Przyciski mające klawisz w grze są wciskane przez jej własny system wejścia, więc zachowują
-- dźwięki, animacje i blokady. Pozostałe wołają te same funkcje autobusu, z których korzysta kokpit.

local VERSION = "1.0.2"
local TICK_MS = 50           -- odczyt poleceń i stanu
local HEARTBEAT_S = 1.0      -- zapis stanu bez zmian
local MAX_CMD_AGE_S = 5      -- starsze polecenia są ignorowane
local MAX_HOLD_S = 15        -- bezpiecznik dla przytrzymanego przycisku (klakson)

local DIR = (os.getenv("LOCALAPPDATA") or "") .. "\\BusSimulator27\\Saved\\"
local STATE_FILE = DIR .. "StreamDeck_state.json"
local CMD_FILE = DIR .. "StreamDeck_cmd.txt"

local function log(msg) print("[BS27StreamDeck] " .. msg .. "\n") end
local function valid(o) return o ~= nil and o:IsValid() end

-- ------------------------------------------------------------------ gracz i autobus
local inputSubsystem
local function getInput()
    if valid(inputSubsystem) then return inputSubsystem end
    inputSubsystem = nil
    for _, s in ipairs(FindAllOf("EnhancedInputLocalPlayerSubsystem") or {}) do
        if s:IsValid() and not s:GetFullName():find("Default__", 1, true) then inputSubsystem = s break end
    end
    return inputSubsystem
end

--- Autobus prowadzony przez lokalnego gracza albo nil.
local function getBus()
    local input = getInput()
    if not input then return nil end
    local player = input:GetOuter()
    if not valid(player) then return nil end
    local pc = player.PlayerController
    if not valid(pc) then return nil end
    local pawn = pc.Pawn
    if not valid(pawn) or not pawn:IsA("/Script/Meerkat.BaseBusPawn") then return nil end
    if not valid(pawn.LightsComponent) or not valid(pawn.DoorsComponent) or not valid(pawn.EngineIgnition) then return nil end
    return pawn
end

local gameplayStatics
--- Pauza (menu Esc). Gra nie przyjmuje wtedy klawiszy, więc nie wykonujemy też poleceń bezpośrednich.
local function isPaused(b)
    if not valid(gameplayStatics) then gameplayStatics = StaticFindObject("/Script/Engine.Default__GameplayStatics") end
    return valid(gameplayStatics) and gameplayStatics:IsGamePaused(b) == true
end

-- ------------------------------------------------------------------ komputer pokładowy
local computerView, computerBus
--- Model widoku komputera pokładowego bieżącego autobusu.
local function getComputer(b)
    if valid(computerView) and computerBus == b:GetAddress() then return computerView end
    computerView, computerBus = nil, b:GetAddress()
    for _, c in ipairs(FindAllOf("VM_BusOnboardComputer") or {}) do
        if c:IsValid() and valid(c.OwningBusPawn) and c.OwningBusPawn:GetAddress() == computerBus then computerView = c break end
    end
    return computerView
end

--- Napis na wyświetlaczu. Gra przyjmuje go dopiero po zalogowaniu w komputerze.
local ledCustom = false
local function setLed(b, hex)
    local c = getComputer(b)
    if not c or not c:IsSomeoneLoggedIn() then return end
    if hex == "0" then
        c:SetAutomaticBusLedText()
        ledCustom = false
    else
        c:SetCustomBusLedText((hex:gsub("%x%x", function(h) return string.char(tonumber(h, 16)) end)))
        ledCustom = true
    end
end

--- Pasażer, który stoi przy kierowcy i czeka na bilet (faza 5), albo nil.
local function ticketBuyer(b)
    local mine = b:GetAddress()
    for _, p in ipairs(FindAllOf("NpcPassengerComponent") or {}) do
        if p:IsValid() and p.State == 5 and valid(p.InsideBus) and p.InsideBus:GetAddress() == mine then return p end
    end
end

local inject
local selling = false
--- Ekrany komputera (EBusOnboardComputerScreen): logowanie, pulpit, sprzedaż biletów i jej potwierdzenie.
local LOGIN_SCREEN, HOME_SCREEN, TICKET_SCREEN, CONFIRM_SCREEN = 1, 3, 5, 6

--- Wpisuje ekran w dane komputera, bez przełączania obrazu. Zwraca, czy gra przyjęła wpis.
local function writeScreen(c, n)
    pcall(function() c.RequestedScreen = n end)
    return c.RequestedScreen == n
end

local widgetLibrary
--- Oddaje grze d-pad pada i kierownicy. Każdy przełączony ekran zaznacza swój przycisk, a zaznaczony
--- przycisk przejmuje d-pad także przy zamkniętym komputerze.
local function releaseGamepad(b)
    if selling or not valid(b) or b.bIsBusComputerModeActive then return end
    local screens, focused = 0, 0
    for _, w in ipairs(FindAllOf("BusOnboardComputerScreenWidget") or {}) do
        if w:IsValid() and not w:GetFullName():find("Default__", 1, true) then
            screens = screens + 1
            if w:HasFocusedDescendants() then focused = focused + 1 end
        end
    end
    if focused > 0 then
        if not valid(widgetLibrary) then widgetLibrary = StaticFindObject("/Script/UMG.Default__WidgetBlueprintLibrary") end
        widgetLibrary:SetFocusToGameViewport()
    end
    log("bilet: ekranów " .. screens .. ", z d-padem " .. focused .. (focused > 0 and ", oddany grze" or ""))
end

--- Po sprzedaży wraca do ekranu sprzed niej, chyba że gracz sam już przeszedł na inny.
--- switched: ekran był naprawdę przełączony, a nie tylko wpisany w dane komputera.
local function leaveTicketScreen(b, before, opened, switched)
    if not valid(b) then return end
    local c = getComputer(b)
    local closed = opened or not b.bIsBusComputerModeActive
    if c and not switched then
        if c.RequestedScreen == TICKET_SCREEN then writeScreen(c, before) end
    elseif c and (c.RequestedScreen == TICKET_SCREEN or c.RequestedScreen == CONFIRM_SCREEN) then
        local target = before
        -- Ekrany przejściowe i sam ekran biletów nie są miejscem, do którego warto wracać przy zamkniętym komputerze.
        if closed and before ~= LOGIN_SCREEN and before ~= 4 and before ~= 7 then target = HOME_SCREEN end
        if target ~= c.RequestedScreen then c:RequestScreen(target) end
    end
    if opened and b.bIsBusComputerModeActive then inject("IA_BusOnboardComputer_Exit") end
    -- Nowy ekran włącza się z opóźnieniem, a zamykanie komputera chwilę trwa, stąd dwie próby.
    for _, ms in ipairs({ 300, 1500 }) do
        ExecuteInGameThreadWithDelay(ms, function()
            local ok, e = pcall(releaseGamepad, b)
            if not ok then log("bilet, błąd zwalniania d-pada: " .. tostring(e)) end
        end)
    end
end

--- Sprzedaje bilet, o który prosi pasażer. Gra podaje kupującego dopiero na ekranie sprzedaży biletów.
--- Najpierw wpisujemy ten ekran tylko w dane komputera, więc obraz się nie zmienia i d-pad zostaje w grze.
--- Drogi awaryjne: przełączenie ekranu (po trzech próbach) i otwarcie komputera (po dziesięciu).
local function sellTicket(b)
    if selling or not getComputer(b) or not ticketBuyer(b) then return end
    local before = getComputer(b).RequestedScreen
    selling = true
    local opened, switched, tries = false, false, 0
    local function finish(msg)
        selling = false
        log("bilet: " .. msg)
        local ok, e = pcall(leaveTicketScreen, b, before, opened, switched)
        if not ok then log("bilet, błąd powrotu do ekranu: " .. tostring(e)) end
    end
    local run
    local function step()
        if not valid(b) then selling = false return end
        local c = getComputer(b)
        if not c or not ticketBuyer(b) then return finish(tries > 0 and "sprzedany za " .. tries .. ". razem, ekran przełączany: " .. tostring(switched) .. ", komputer otwierany: " .. tostring(opened) or "pasażer zrezygnował") end
        tries = tries + 1
        if tries > 30 then return finish("nie udało się sprzedać, ekran " .. tostring(c.RequestedScreen)) end
        if not switched and (tries > 3 or not writeScreen(c, TICKET_SCREEN)) then
            switched = true
            -- Bez cofnięcia wpisu gra uznałaby, że ten ekran już jest włączony.
            writeScreen(c, before)
            c:RequestScreen(TICKET_SCREEN)
        elseif switched and c.RequestedScreen ~= TICKET_SCREEN then
            c:RequestScreen(TICKET_SCREEN)
        end
        c:UpdateNpcTicketBuyer()
        if valid(c.NpcTicketBuyer) then
            local t = c.RequestedTicket
            c:SelectTicketZone(t.PricingZone)
            c:SelectTicketDiscount(t.Discount)
            c:SelectTicketsQuantity(t.Quantity)
            if c.CanSellTicket and not c.WrongTicket then c:TryToSellTicket() end
        elseif not opened and tries == 10 and not b.bIsBusComputerModeActive then
            opened = true
            inject("IA_BusCameras_SwitchTo_BusComputer")
        end
        ExecuteInGameThreadWithDelay(200, run)
    end
    function run()
        local ok, e = pcall(step)
        if not ok then finish("błąd: " .. tostring(e)) end
    end
    run()
end

-- ------------------------------------------------------------------ akcje wejścia gry
local actions = {}
local function getAction(name)
    if valid(actions[name]) then return actions[name] end
    actions = {}
    for _, a in ipairs(FindAllOf("InputAction") or {}) do
        if a:IsValid() then actions[a:GetFName():ToString()] = a end
    end
    return actions[name]
end

function inject(name)
    local input, action = getInput(), getAction(name)
    if not input or not action then return false end
    input:InjectInputVectorForAction(action, { X = 1.0, Y = 0.0, Z = 0.0 }, {}, {})
    return true
end

--- Przytrzymane akcje: nazwa -> czas rozpoczęcia. Wstrzykiwane w każdej klatce.
local held = {}
local holdLoop
local function hold(name)
    held[name] = os.clock()
    inject(name)
    if holdLoop then return end
    holdLoop = LoopInGameThreadAfterFrames(1, function()
        for n, t0 in pairs(held) do
            if os.clock() - t0 > MAX_HOLD_S then held[n] = nil else inject(n) end
        end
        if next(held) == nil then
            CancelDelayedAction(holdLoop)
            holdLoop = nil
        end
    end)
end

-- ------------------------------------------------------------------ polecenia
local function powered(b) return b.EngineIgnition:GetIgnitionPowerState() > 0 end
local function mainLight(n) return function(b) if n == 0 or powered(b) then b.LightsComponent:ServerSetMainLightState(n) end end end
local function wipers(n) return function(b) if n == 0 or powered(b) then b.BusVisibilityComponent:ServerSetWipersState(n, false) end end end
local function retarder(n) return function(b) if b.Retarder:IsRetarderEnabled() then b.Retarder:ServerSetRetarderMode(n) end end end
local function doorLock(i) return function(b) if i < #b.DoorsComponent.OpenedDoors then b.DoorsComponent:ServerToggleDoorLock(i) end end end

--- Tekst: akcja wejścia gry. Funkcja: bezpośrednie wywołanie na autobusie.
local COMMANDS = {
    -- drzwi i pasażerowie
    door1 = "IA_Door1", door2 = "IA_Door2", door3 = "IA_Door3", door4 = "IA_Door4", door5 = "IA_Door5",
    door_all = "IA_DoorAll",
    door_lock1 = doorLock(0), door_lock2 = doorLock(1), door_lock3 = doorLock(2), door_lock4 = doorLock(3), door_lock5 = doorLock(4),
    kneel = "IA_Kneeling", ramp = "IA_Ramp",
    -- światła
    main_light_cycle = function(b) if powered(b) then b.LightsComponent:ServerToggleMainLightState() end end,
    main_light_off = mainLight(0), main_light_parking = mainLight(1), main_light_on = mainLight(2),
    high_beam = "IA_Lights_HighBeams",
    indicator_left = "IA_Lights_TurnSignal_Left", indicator_right = "IA_Lights_TurnSignal_Right", warning_lights = "IA_Lights_Warning",
    amber_lights = "IA_Lights_Amber",
    cabin_light = "IA_Lights_Interior_CabinDriver", cashier_light = "IA_Lights_Interior_CabinSide", passenger_light = "IA_Lights_Interior_Passenger",
    dashboard_light = function(b) if powered(b) then b.LightsComponent:ServerToggleDashboardLight() end end,
    -- jazda
    power = "IA_Cycle_Battery", ignition = "IA_Engine_Ignition",
    -- Silnik bez 4-sekundowego rozruchu, tylko przy włączonym zasilaniu.
    engine_quick = function(b)
        local E = b.EngineIgnition
        if powered(b) and E:GetCurrentEngineIgnitionPhase() == 0 then E:ServerForceEngineTurnedOn() end
    end,
    gear_d = "IA_GearModeD", gear_n = "IA_GearModeN", gear_r = "IA_GearModeR", gear_up = "IA_GearChangeUp", gear_down = "IA_GearChangeDown",
    parking_brake = "IA_Brakes_ParkingBrake", speed_limiter = "IA_SpeedLimiter", horn = "IA_Horn",
    retarder_cycle = "IA_Retarder", retarder_0 = retarder(0), retarder_1 = retarder(1), retarder_2 = retarder(2), retarder_3 = retarder(3),
    -- szyby i klimat
    wipers_cycle = "IA_WindshieldWiper", wipers_0 = wipers(0), wipers_1 = wipers(1), wipers_2 = wipers(2), wipers_3 = wipers(3),
    air_condition = "IA_AirConditioning", heating = "IA_Heating",
    driver_window = function(b) b.BusVisibilityComponent:ServerToggleDriverWindowState() end,
    visor_front = function(b) b.BusVisibilityComponent:ServerToggleFrontSunVisorState() end,
    visor_side = function(b) b.BusVisibilityComponent:ServerToggleSideSunVisorState() end,
    -- kabina
    onboard_computer = function(b) inject(b.bIsBusComputerModeActive and "IA_BusOnboardComputer_Exit" or "IA_BusCameras_SwitchTo_BusComputer") end,
    seat_adjust = "IA_ToggleAdjustSeatMode",
    seat_up = "IA_AdjustSeat_MovePositionUp", seat_down = "IA_AdjustSeat_MovePositionDown",
    seat_left = "IA_AdjustSeat_MovePositionLeft", seat_right = "IA_AdjustSeat_MovePositionRight",
    sell_ticket = sellTicket,
    leave_seat = "IA_LeaveDriverSeat", charging = "IA_Charging", map = "IA_ToggleMapMenu",
    -- kamery
    camera_cycle = "IA_CameraControls_CycleCameras", camera_driver = "IA_BusCameras_SwitchTo_Driver",
    camera_outside = "IA_BusCameras_SwitchTo_OutsideTop", camera_mirror = "IA_BusCameras_SwitchTo_PassengerMirror",
    dashboard_zoom = "IA_CameraControls_DashboardZoom",
}

local function execute(op, name)
    local bus = getBus()
    -- Zwolnienie działa zawsze, także po wyjściu z autobusu. Mapa musi dać się zamknąć w czasie pauzy.
    if op ~= "up" and (not bus or (isPaused(bus) and name ~= "map")) then return end
    if op == "led" then setLed(bus, name) return end
    local cmd = COMMANDS[name]
    if not cmd then log("nieznane polecenie: " .. tostring(name)) return end
    if type(cmd) == "string" then
        if op == "up" then held[cmd] = nil elseif op == "down" then hold(cmd) else inject(cmd) end
    elseif op ~= "up" then
        cmd(bus)
    end
end

-- ------------------------------------------------------------------ odczyt poleceń
local cmdOffset
local function readCommands()
    local f = io.open(CMD_FILE, "rb")
    if not f then cmdOffset = 0 return end
    local size = f:seek("end")
    -- Pierwszy odczyt po starcie gry: pomijamy wszystko, co wciśnięto wcześniej.
    if not cmdOffset then cmdOffset = size end
    if size < cmdOffset then cmdOffset = 0 end
    if size == cmdOffset then f:close() return end
    f:seek("set", cmdOffset)
    local data = f:read(size - cmdOffset) or ""
    f:close()
    -- Tylko pełne linie, reszta zostaje na następny odczyt.
    local last = data:match(".*()\n")
    if not last then return end
    cmdOffset = cmdOffset + last
    for ts, op, name in data:sub(1, last):gmatch("(%d+) (%a+) ([%w_]+)") do
        if os.time() - tonumber(ts) / 1000 <= MAX_CMD_AGE_S then
            local ok, e = pcall(execute, op, name)
            if not ok then log("błąd polecenia " .. name .. ": " .. tostring(e)) end
        end
    end
end

-- ------------------------------------------------------------------ odczyt stanu
--- Pasażer wcisnął STOP (zeruje się po otwarciu drzwi i przy zmianie autobusu).
local stopRequested = false

--- Nazwa do porównywania: małe litery, bez spacji i łączników.
local function plain(name) return (name:gsub("[%s_%-]", ""):lower()) end

--- Autobusy, których dane nazywają się w grze inaczej niż sam autobus. Pozostałe mają obie nazwy takie same.
local MODEL_ALIASES = {
    byd18ebus = "byd18mebus",
    ebusco12m = "ebusco212m", ebusco18m = "ebusco218m", ebusco30 = "ebusco3",
    mercedescapacitygl = "mercedesbenzcapacity",
    mercedescitaro = "mercedesbenzcitaro", mercedescitaroalt = "mercedesbenzcitaroalt",
    mercedesecitaro = "mercedesbenzecitaro", mercedesecitarog = "mercedesbenzecitarog", mercedesecitarofuelcell = "mercedesbenzecitarofuelcell",
    scaniairizari8 = "scaniairizar", thomassaftlinerc2 = "thomasc2",
}
local MODEL_RETRY_S = 5      -- ponowne szukanie danych modelu, gdy gra jeszcze ich nie wczytała

--- Dane modelu (nazwa, wyposażenie) czytane raz na autobus.
local modelCache = {}
local function modelInfo(b)
    local key = b:GetFName():ToString()
    local again = modelCache.key == key
    if again and (modelCache.found or os.clock() < modelCache.retryAt) then return modelCache end
    if not again then stopRequested, ledCustom = false, false end
    local class = b:GetClass():GetFName():ToString():gsub("^BPP_Bus_", ""):gsub("_C$", "")
    local info = { key = key, name = class:gsub("_", " ") }
    local wanted = MODEL_ALIASES[plain(class)] or plain(class)
    local found
    for _, m in ipairs(FindAllOf("BusModelDataAsset") or {}) do
        if m:IsValid() and plain(m:GetFName():ToString():gsub("^BusModel_", "")) == wanted then found = m break end
    end
    if found then
        local minor = found.MinorComponents
        info.name = found.DisplayName:ToString()
        info.kneel = found.KneelingAvailability == 1
        info.allDoors = found.AllDoorsButtonAvailability == 1
        info.amber = minor.AmberLightsConfig.bIsRelevant
        info.window = minor.DriverWindowConfig.bIsRelevant
        info.visorFront = minor.FrontWindowShieldConfig.bIsRelevant
        info.visorSide = minor.SideWindowShieldConfig.bIsRelevant
    end
    local installed = {}
    b.BusConfigs.InstalledBinaryComponents:ForEach(function(_, e) installed[e:get()] = true end)
    info.limiter = installed[4] == true
    info.found, info.retryAt = found ~= nil, os.clock() + MODEL_RETRY_S
    modelCache = info
    if found or not again then log("autobus: " .. info.name .. (found and "" or " (bez danych modelu)")) end
    return info
end

-- ------------------------------------------------------------------ sygnał STOP pasażera
local stopHooked = false
--- Gra odgrywa dzwonek funkcją BroadcastPlayAlarmSound. Sygnał gaśnie po otwarciu drzwi.
local function hookStopRequest()
    if stopHooked then return end
    stopHooked = pcall(RegisterHook, "/Script/Meerkat.BusStopOnDemandComponent:BroadcastPlayAlarmSound", function(self)
        local bus = getBus()
        if bus and self:get():GetOuter():GetAddress() == bus:GetAddress() then stopRequested = true end
    end)
end

-- ------------------------------------------------------------------ prędkość na drodze
local engineView
--- Dane z prędkościomierza gry: jednostki i ograniczenie na bieżącej drodze (cm/s).
local function getEngineView()
    if valid(engineView) then return engineView end
    engineView = nil
    for _, v in ipairs(FindAllOf("VM_VehicleEngine") or {}) do
        if v:IsValid() and not v:GetFullName():find("Default__", 1, true) then engineView = v break end
    end
    return engineView
end
local function round(x) return math.floor(x + 0.5) end

--- Brak danych modelu oznacza "nie wiadomo", wtedy przycisk zostaje aktywny.
local function orTrue(v) if v == nil then return true end return v end

--- Fazy pasażera (ENpcBoardingPhase), w których nie trzeba już na niego czekać.
local SETTLED = { [2] = true, [10] = true, [11] = true, [12] = true, [13] = true }

local doorsOpenReads = 0
--- Pasażerowie: ilu jedzie, na ilu trzeba jeszcze poczekać z zamknięciem drzwi i kto chce bilet.
local function readPassengers(b, s)
    local mine = b:GetAddress()
    local function inside(p) return valid(p.InsideBus) and p.InsideBus:GetAddress() == mine end
    local riding, waiting, wheelchair = 0, 0, false
    s.ticket = ""
    for _, p in ipairs(FindAllOf("NpcPassengerComponent") or {}) do
        if p:IsValid() and inside(p) then
            riding = riding + 1
            if p.bBlockingBusDoor then waiting = waiting + 1 end
            if p.State == 5 then
                local t = p.RequiredTicketType
                s.ticket = t.PricingZone .. "/" .. t.Discount .. "/" .. t.Quantity
            end
        end
    end
    local x = b.PassengersExchangeComponent.PassengersExchangeData
    x.Boarding:ForEach(function(_, e)
        local p = e:get()
        if p:IsValid() then
            if not (SETTLED[p.State] and inside(p)) then waiting = waiting + 1 end
            if p.PassengerType == 1 and not inside(p) then wheelchair = true end
        end
    end)
    x.Leaving:ForEach(function(_, e)
        local p = e:get()
        if p:IsValid() and inside(p) then
            waiting = waiting + 1
            if p.PassengerType == 1 then wheelchair = true end
        end
    end)
    -- Zaraz po otwarciu drzwi gra jeszcze nie podaje, kto wsiada. Przez pierwszą chwilę "0 czekających" nic nie znaczy.
    if b.BusServicingTripLogic.ServicingState == 2 then doorsOpenReads = doorsOpenReads + 1 else doorsOpenReads = 0 end
    if waiting == 0 and doorsOpenReads > 0 and doorsOpenReads < 6 then waiting = 1 end
    s.passengers, s.waiting, s.wheelchair = riding, waiting, wheelchair
end

--- Komputer pokładowy: kurs, następny przystanek, bilety i wyświetlacz.
local function readTrip(b, s)
    local trip = b.BusServicingTripLogic
    s.trip = trip.ServicingState
    s.at_stop = trip.bIsBusOverlappingTargetBusStopBayArea
    s.next_stop, s.next_time = "", ""
    s.logged_in, s.led, s.led_custom = false, "", false
    local c = getComputer(b)
    if not c then return end
    s.logged_in = c:IsSomeoneLoggedIn()
    if not s.logged_in then ledCustom = false end
    s.led = c:GetCurrentLedMainText():ToString()
    s.led_custom = ledCustom
    for _, e in ipairs(c:GetRouteEntries()) do
        local x = e
        if not pcall(function() return x.BusStopName:ToString() end) then x = e:get() end
        -- 1: następny, 4: następny i zarazem ostatni
        if x.BusStopState == 1 or x.BusStopState == 4 then
            s.next_stop, s.next_time = x.BusStopName:ToString(), x.Time:ToString()
        end
    end
end

local weather, clock, prefs
local function single(cached, class)
    if valid(cached) then return cached end
    for _, o in ipairs(FindAllOf(class) or {}) do
        if o:IsValid() and not o:GetFullName():find("Default__", 1, true) then return o end
    end
end

--- Światła i wycieraczki odpowiednie do pory i deszczu, według progów z ustawień samej gry.
local function readWeather(s)
    weather, clock, prefs = single(weather, "DynamicWeather"), single(clock, "MeerkatTimeSubsystem"), single(prefs, "GameplayPreferencesConfig")
    if not (weather and clock and prefs) then return end
    local rain, time = weather:GetRainIntensity(), clock:GetTimeOfDay()
    s.want_lights = (time >= prefs.TurnOnLightsTime or time < prefs.TurnOffLightsTime) and 2 or 0
    s.want_wipers = rain >= prefs.WipersConstantThreshold and 3 or rain >= prefs.WipersMediumThreshold and 2 or rain >= prefs.WipersSlowThreshold and 1 or 0
end

--- Zapas czasu w sekundach, ten sam, który pokazuje gra. Ujemny oznacza spóźnienie.
--- W trasie gra liczy do przyjazdu, a po otwarciu drzwi do odjazdu.
local function readPunctuality(b, s)
    local c = getComputer(b)
    if not c or not s.next_stop or s.next_stop == "" then return end
    local left = {}
    if c:GetTimeLeftToNextBusStop(left) and left.Ticks then
        local seconds = left.Ticks / 10000000
        s.seconds_left = seconds < 0 and math.ceil(seconds) or math.floor(seconds)
    end
end

--- Droższe odczyty, wykonywane co szósty raz (około 300 ms).
local slowTick, slowState = 0, {}
local function readSlow(b)
    local s = {}
    for _, f in ipairs({ readPassengers, readTrip, readPunctuality }) do
        local ok, e = pcall(f, b, s)
        if not ok then log("błąd odczytu kursu: " .. tostring(e)) end
    end
    pcall(readWeather, s)
    return s
end

local function readState(b)
    hookStopRequest()
    local info = modelInfo(b)
    local L, V, D, E = b.LightsComponent, b.BusVisibilityComponent, b.DoorsComponent, b.EngineIgnition
    local doors = #D.OpenedDoors
    local s, a = {}, {}

    s.paused = isPaused(b)
    s.power = E:GetIgnitionPowerState()
    s.ignition = E:GetCurrentEngineIgnitionPhase()
    s.gear = b.TransmissionComponent:GetCurrentGearMode()
    s.parking_brake = b.ParkingBrakeComponent:GetIsParkingBrakeEnabled()
    s.speed_limiter = b.BusMovementComponent:IsSpeedLimiterEnabled()
    s.retarder = b.Retarder:GetRetarderMode()
    s.horn = b.Horn:IsHornPlaying()

    for i = 1, doors do
        s["door" .. i] = D:IsDoorOpenedOrOpening(i - 1)
        -- Ruch drzwi do animacji: 1 otwierają się, -1 zamykają się, 0 stoją.
        s["door_move" .. i] = D:IsDuringOpeningTransition(i - 1) and 1 or D:IsDuringClosingTransition(i - 1) and -1 or 0
        s["door_lock" .. i] = D:IsDoorLocked(i - 1)
    end
    s.door_all = D:AreAllDoorsOpenedOrOpening()
    s.kneel = b.KneelingComponent.bIsKneeling
    -- Podnoszenie trwa ponad sekundę i do jego końca gra nie pozwala zwolnić hamulca.
    s.raised = b.KneelingComponent.KneelingAlpha < 0.001
    s.kneel_alpha = math.floor(b.KneelingComponent.KneelingAlpha * 100 + 0.5) / 100
    s.selling = selling
    s.ramp = b.RampComponent.CurrentRampState

    s.main_light = L:GetMainLightState()
    s.high_beam = L:GetHighBeamsState()
    s.cabin_light = L:GetCabinLightsState()
    s.cashier_light = L:GetCashierLightState()
    s.passenger_light = L:GetPassengerLightState()
    s.dashboard_light = L:GetDashboardLightState()
    s.amber_lights = L:AreAmberLightsTurnedOn()
    s.warning_lights = L:IsWarningLightsActive()
    local blinker = L:GetActiveBlinker()
    s.indicator_left = not s.warning_lights and blinker == 1
    s.indicator_right = not s.warning_lights and blinker == 2
    s.blink = (s.warning_lights or blinker ~= 0) and L:IsBlinkingBrightPhaseOn()

    s.wipers = V:GetWipersState()
    s.driver_window = V:GetDriverWindowOpened()
    s.visor_front = V:GetFrontSunVisorOpened()
    s.visor_side = V:GetSideSunVisorOpened()
    s.air_condition = b.AirCondition:IsFunctionalityEnabled()
    s.heating = b.Heating:IsFunctionalityEnabled()

    local view = getEngineView()
    local kmh = 1
    s.road_limit = 0
    if view then
        if view.SpeedUnits == 1 then kmh = 0.621371 end
        s.road_limit = round(view.TrafficSpeedLimit * 0.036 * kmh)
    end
    s.speed = round(math.abs(b:GetCurrentSpeedKMH()) * kmh)
    s.speed_limit = round(b.BusMovementComponent:GetSpeedLimiterValue() * kmh)
    -- Ocena samej gry: 4 to za szybko, 5 to o wiele za szybko.
    s.speeding = b.SpeedingDetectionComponent.CurrentBusSpeedState >= 4
    s.fuel = round(b.FuelComponent:GetFuelPercentage() * 100)
    s.temperature = round(b:GetTemperatureInsideBus())
    for i = 1, doors do
        if s["door" .. i] then stopRequested = false end
    end
    s.stop_request = stopRequested

    s.onboard_computer = b.bIsBusComputerModeActive
    s.seat_adjust = b.bAdjustSeatModeEnabled
    s.dashboard_zoom = b:IsCameraZoomedToDashboard()
    s.camera = b.MultiCamera:GetCurrentCameraType()

    a.doors = doors
    a.door_all = orTrue(info.allDoors)
    a.kneel = orTrue(info.kneel)
    a.ramp = b.RampComponent.bRampEnabled
    a.retarder = b.Retarder:IsRetarderEnabled()
    a.speed_limiter = info.limiter
    a.amber_lights = orTrue(info.amber)
    a.air_condition = b.AirCondition:IsAcquiredFunctionality()
    a.heating = b.Heating:IsAcquiredFunctionality()
    a.driver_window = orTrue(info.window)
    a.visor_front = orTrue(info.visorFront)
    a.visor_side = orTrue(info.visorSide)
    slowTick = slowTick + 1
    if slowTick % 6 == 1 then slowState = readSlow(b) end
    for k, v in pairs(slowState) do s[k] = v end
    return s, a, info.name
end

-- ------------------------------------------------------------------ zapis stanu
local function encode(v)
    if type(v) == "table" then
        local keys, out = {}, {}
        for k in pairs(v) do keys[#keys + 1] = k end
        table.sort(keys)
        for _, k in ipairs(keys) do out[#out + 1] = '"' .. k .. '":' .. encode(v[k]) end
        return "{" .. table.concat(out, ",") .. "}"
    elseif type(v) == "string" then
        return '"' .. v:gsub('[%c"\\]', function(c) return string.format("\\u%04x", c:byte()) end) .. '"'
    end
    return tostring(v)
end

local lastBody, lastWrite, seq = nil, -math.huge, 0
local function writeState()
    local bus = getBus()
    local body
    if bus then
        local s, a, name = readState(bus)
        body = '"bus":' .. encode(name) .. ',"state":' .. encode(s) .. ',"available":' .. encode(a)
    else
        body = '"bus":null,"state":{},"available":{}'
    end
    local now = os.clock()
    if body == lastBody and now - lastWrite < HEARTBEAT_S then return end
    local f = io.open(STATE_FILE, "wb")
    if not f then return end
    seq = seq + 1
    f:write('{"mod":"' .. VERSION .. '","seq":' .. seq .. "," .. body .. "}")
    f:close()
    lastBody, lastWrite = body, now
end

-- ------------------------------------------------------------------ pętla
local lastError
local function guarded(fn)
    local ok, e = pcall(fn)
    if not ok and e ~= lastError then
        lastError = e
        log("błąd: " .. tostring(e))
    end
end

LoopInGameThreadWithDelay(TICK_MS, function()
    guarded(readCommands)
    guarded(writeState)
end)
log("wersja " .. VERSION .. " uruchomiona, pliki w " .. DIR)
