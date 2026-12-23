-- Bus Simulator 27 (BusSimulator27-Win64-Shipping.exe, UE 5.6.1)
-- UObject* StaticConstructObject_Internal(const FStaticConstructObjectParameters&)
-- UE4SS 4.0.0 nie znajduje tej funkcji własnym skanem, ten wzorzec trafia dokładnie raz.
function Register()
    return "4C 8B DC 55 53 41 56 49 8D AB ?? ?? ?? ?? 48 81 EC ?? ?? ?? ?? 48 8B 05 ?? ?? ?? ?? 48 33 C4 48 89 85 ?? ?? ?? ?? 8B 41 70"
end

function OnMatchFound(MatchAddress)
    return MatchAddress
end
