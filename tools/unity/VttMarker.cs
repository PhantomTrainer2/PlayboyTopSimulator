// VTT Engine — marcador de metadados para cenas Unity.
//
// Adicione este componente a GameObjects que devem virar elementos do Virtual Tabletop
// (paredes, portas, luzes, notas...). Depois use o menu "VTT > Aplicar convenção de nomes"
// (script VttExportHelper.cs, pasta Editor) para codificar o tipo e os parâmetros no NOME do
// objeto (ex.: DOOR_Entrada[locked], LIGHT_Tocha[flicker,intensity=30], REVERB_Caverna[cave]).
// Os nomes sobrevivem a qualquer exportador glTF (UnityGLTF, glTFast), e o importador do VTT
// reconhece os prefixos. Veja docs/IMPORT_PIPELINE.md.
//
// Coloque este arquivo em qualquer pasta de scripts do projeto (NÃO dentro de "Editor").

using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

public enum VttType
{
    Collider,
    Wall,
    Door,
    Window,
    Light,
    Spawn,
    Note,
    Sound,
    Reverb,
    Water,
    Mirror,
    Glass,
    Trap
}

public enum VttDoorState { Closed, Open, Locked, Destroyed }
public enum VttLightType { Point, Spot, Directional }
public enum VttLightAnimation { None, Flicker, Pulse, Strobe }
public enum VttReverbPreset { Cave, Carpet, Metal, Hall, Bathroom, Forest }

[DisallowMultipleComponent]
[AddComponentMenu("VTT/VTT Marker")]
public class VttMarker : MonoBehaviour
{
    [Tooltip("Tipo do elemento no VTT")]
    public VttType type = VttType.Wall;

    [Tooltip("Entidade começa oculta (camada do mestre)")]
    public bool gmOnly = false;

    [Header("Porta")]
    public VttDoorState doorState = VttDoorState.Closed;
    [Tooltip("Inverte o sentido de abertura")]
    public bool invertSwing = false;

    [Header("Janela")]
    public bool curtainsClosed = false;

    [Header("Luz")]
    public VttLightType lightType = VttLightType.Point;
    public Color lightColor = new Color(1f, 0.62f, 0.3f);
    [Tooltip("Intensidade em candelas")]
    public float lightIntensity = 20f;
    [Tooltip("Alcance em metros")]
    public float lightDistance = 10f;
    public VttLightAnimation lightAnimation = VttLightAnimation.None;

    [Header("Nota / Spawn")]
    public string noteTitle = "";
    [TextArea] public string noteText = "";

    [Header("Som")]
    public string soundUrl = "";
    [Range(0f, 1f)] public float soundVolume = 0.8f;
    public bool soundLoop = true;

    [Header("Reverb")]
    public VttReverbPreset reverbPreset = VttReverbPreset.Cave;
    [Range(0f, 1f)] public float reverbWet = 0.5f;

    [Header("Armadilha")]
    public string trapDamage = "2d6";
    public int trapDc = 15;
    public string trapMessage = "Uma armadilha foi disparada!";

    static readonly Dictionary<VttType, string> Prefixes = new Dictionary<VttType, string>
    {
        { VttType.Collider, "COL_" },
        { VttType.Wall, "WALL_" },
        { VttType.Door, "DOOR_" },
        { VttType.Window, "WINDOW_" },
        { VttType.Light, "LIGHT_" },
        { VttType.Spawn, "SPAWN_" },
        { VttType.Note, "NOTE_" },
        { VttType.Sound, "SOUND_" },
        { VttType.Reverb, "REVERB_" },
        { VttType.Water, "WATER_" },
        { VttType.Mirror, "MIRROR_" },
        { VttType.Glass, "GLASS_" },
        { VttType.Trap, "TRAP_" },
    };

    public static IEnumerable<string> AllPrefixes => Prefixes.Values;

    public static string PrefixFor(VttType t) => Prefixes[t];

    public static bool TryGetTypeFromPrefix(string prefix, out VttType type)
    {
        foreach (var kv in Prefixes)
        {
            if (string.Equals(kv.Value, prefix, System.StringComparison.Ordinal))
            {
                type = kv.Key;
                return true;
            }
        }
        type = VttType.Wall;
        return false;
    }

    static string F(float v) => v.ToString("0.###", CultureInfo.InvariantCulture);

    static string Hex(Color c)
    {
        return "#" + ColorUtility.ToHtmlStringRGB(c).ToLowerInvariant();
    }

    /// <summary>Parâmetros codificados entre colchetes no nome (sem os colchetes).</summary>
    public List<string> BuildParameters()
    {
        var p = new List<string>();
        switch (type)
        {
            case VttType.Door:
                p.Add(doorState.ToString().ToLowerInvariant());
                if (invertSwing) p.Add("swing=-1");
                break;
            case VttType.Window:
                if (curtainsClosed) p.Add("curtains");
                break;
            case VttType.Light:
                if (lightType != VttLightType.Point) p.Add(lightType.ToString().ToLowerInvariant());
                if (lightAnimation != VttLightAnimation.None) p.Add(lightAnimation.ToString().ToLowerInvariant());
                p.Add("intensity=" + F(lightIntensity));
                p.Add("distance=" + F(lightDistance));
                p.Add("color=" + Hex(lightColor));
                break;
            case VttType.Reverb:
                p.Add(reverbPreset.ToString().ToLowerInvariant());
                if (Mathf.Abs(reverbWet - 0.5f) > 0.001f) p.Add("wet=" + F(reverbWet));
                break;
            case VttType.Sound:
                if (!string.IsNullOrEmpty(soundUrl)) p.Add("url=" + soundUrl.Replace(",", "%2C").Replace("]", "%5D"));
                p.Add("volume=" + F(soundVolume));
                if (!soundLoop) p.Add("noloop");
                break;
            case VttType.Trap:
                if (!string.IsNullOrEmpty(trapDamage)) p.Add("damage=" + trapDamage.Replace(",", ""));
                p.Add("dc=" + trapDc);
                break;
        }
        if (gmOnly && type != VttType.Trap) p.Add("hidden");
        return p;
    }

    /// <summary>Nome final: PREFIXO_Base[param1,param2]</summary>
    public string BuildName(string baseName)
    {
        var parms = BuildParameters();
        string name = PrefixFor(type) + baseName;
        if (parms.Count > 0) name += "[" + string.Join(",", parms) + "]";
        return name;
    }

    void OnDrawGizmos()
    {
        Color c;
        switch (type)
        {
            case VttType.Wall: case VttType.Collider: c = new Color(1f, 0.3f, 0.2f, 0.6f); break;
            case VttType.Door: c = new Color(1f, 0.8f, 0.2f, 0.7f); break;
            case VttType.Window: c = new Color(0.4f, 0.8f, 1f, 0.7f); break;
            case VttType.Light: c = lightColor; break;
            case VttType.Trap: c = new Color(0.8f, 0f, 0.8f, 0.6f); break;
            case VttType.Reverb: c = new Color(0.3f, 1f, 0.5f, 0.3f); break;
            default: c = new Color(1f, 1f, 1f, 0.5f); break;
        }
        Gizmos.color = c;
        var r = GetComponent<Renderer>();
        if (r != null) Gizmos.DrawWireCube(r.bounds.center, r.bounds.size);
        else Gizmos.DrawWireSphere(transform.position, 0.3f);
    }
}
