// VTT Engine — configurações da cena exportadas junto com o mapa.
// Adicione este componente a qualquer GameObject da cena (ex.: um vazio "VTT Settings").
// Na exportação ("VTT > Exportar cena inteira"), ele vira um nó SCENE_Settings[...] que o VTT
// lê para configurar céu, hora, grade e névoa da cena importada.
using System.Globalization;
using UnityEngine;

public enum VttSkyPreset { Auto, Day, Afternoon, Night, Cloudy, Rain, Storm }
public enum VttGridUnit { Meters, Feet, Inches }

[DisallowMultipleComponent]
[AddComponentMenu("VTT/Configurações da Cena VTT")]
public class VttSceneSettings : MonoBehaviour
{
    [Tooltip("Nome da cena no VTT (vazio = nome da cena Unity)")]
    public string sceneName = "";
    public VttSkyPreset sky = VttSkyPreset.Auto;
    [Range(0f, 24f)] public float timeOfDay = 14f;
    [Tooltip("Ambiente interno: sem céu (masmorras, interiores)")]
    public bool indoor = false;
    [Header("Grade")]
    public float gridSize = 1.5f;
    public VttGridUnit gridUnit = VttGridUnit.Meters;
    public bool showGrid = true;
    [Header("Névoa volumétrica")]
    public bool fog = false;
    [Range(0f, 0.3f)] public float fogDensity = 0.03f;
    [Header("Luz")]
    [Range(0f, 3f)] public float ambient = 1f;

    static string F(float v) => v.ToString("0.###", CultureInfo.InvariantCulture);

    /// <summary>Nome do nó exportado, ex.: SCENE_Masmorra[sky=storm,time=22,grid=1.5,unit=m]</summary>
    public string BuildNodeName(string fallbackName)
    {
        string n = string.IsNullOrEmpty(sceneName) ? fallbackName : sceneName;
        n = n.Replace("[", "(").Replace("]", ")").Replace(",", " ");
        string unit = gridUnit == VttGridUnit.Feet ? "ft" : gridUnit == VttGridUnit.Inches ? "in" : "m";
        string skyId = sky.ToString().ToLowerInvariant();
        return "SCENE_" + n + "[sky=" + skyId + ",time=" + F(timeOfDay) + ",grid=" + F(gridSize) + ",unit=" + unit +
               ",showGrid=" + (showGrid ? "true" : "false") + ",fog=" + (fog ? "true" : "false") + ",fogDensity=" + F(fogDensity) +
               ",indoor=" + (indoor ? "true" : "false") + ",ambient=" + F(ambient) + "]";
    }
}
