// VTT Engine — utilitários de editor Unity para exportar mapas ao VTT.
//
// Coloque este arquivo numa pasta chamada "Editor" (ex.: Assets/VTT/Editor/).
//
// Fluxo recomendado:
//   1. Adicione o componente VttMarker aos objetos especiais (ou use "VTT > Adicionar marcador
//      aos selecionados") e configure tipo/parâmetros no Inspector.
//   2. Menu "VTT > Aplicar convenção de nomes": renomeia os objetos para
//      PREFIXO_Nome[parametros] (ex.: DOOR_Entrada[locked], LIGHT_Tocha[flicker]).
//   3. Exporte para .glb:
//      - UnityGLTF (https://github.com/KhronosGroup/UnityGLTF): selecione a raiz do mapa >
//        botão direito > "UnityGLTF > Export selected as GLB".
//      - glTFast (com.unity.cloud.gltfast): menu "File > Export > Scene (glTF-Binary)" ou
//        "Assets > Export glTF-Binary" para prefabs.
//      Escala: 1 unidade Unity = 1 metro (igual ao VTT). Y para cima (os exportadores já convertem).
//   4. (Opcional) Renomeie o .glb para .vttmap e envie pela Biblioteca do VTT.
//   5. "VTT > Remover prefixos" restaura os nomes originais se quiser continuar editando.
//
// Prefabs do Unity: abra o prefab (ou instancie na cena), aplique os nomes e exporte a raiz.
#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

public static class VttExportHelper
{
    static readonly Regex NameRx = new Regex(@"^(?<prefix>[A-Z]+_)?(?<base>.*?)(\[(?<params>[^\]]*)\])?$");

    static VttMarker[] FindMarkers()
    {
#if UNITY_2023_1_OR_NEWER
        return Object.FindObjectsByType<VttMarker>(FindObjectsInactive.Include, FindObjectsSortMode.None);
#else
        return Object.FindObjectsOfType<VttMarker>(true);
#endif
    }

    static IEnumerable<GameObject> AllSceneObjects()
    {
#if UNITY_2023_1_OR_NEWER
        var all = Object.FindObjectsByType<Transform>(FindObjectsInactive.Include, FindObjectsSortMode.None);
#else
        var all = Object.FindObjectsOfType<Transform>(true);
#endif
        foreach (var t in all) yield return t.gameObject;
    }

    /// <summary>Remove prefixo VTT conhecido e colchetes do nome.</summary>
    public static string StripConvention(string name)
    {
        var m = NameRx.Match(name);
        if (!m.Success) return name;
        string prefix = m.Groups["prefix"].Value;
        string baseName = m.Groups["base"].Value;
        bool known = false;
        foreach (var p in VttMarker.AllPrefixes)
        {
            if (string.Equals(p, prefix, System.StringComparison.Ordinal)) { known = true; break; }
        }
        if (!known) baseName = prefix + baseName; // prefixo qualquer (não-VTT): mantém
        return string.IsNullOrEmpty(baseName) ? name : baseName;
    }

    [MenuItem("VTT/Aplicar convenção de nomes", false, 1)]
    public static void ApplyNaming()
    {
        int n = 0;
        foreach (var marker in FindMarkers())
        {
            var go = marker.gameObject;
            string target = marker.BuildName(StripConvention(go.name));
            if (go.name == target) continue;
            Undo.RecordObject(go, "VTT: aplicar convenção de nomes");
            go.name = target;
            EditorUtility.SetDirty(go);
            n++;
        }
        Debug.Log($"[VTT] {n} objeto(s) renomeados com a convenção de nomes.");
    }

    [MenuItem("VTT/Remover prefixos", false, 2)]
    public static void RemovePrefixes()
    {
        int n = 0;
        foreach (var go in AllSceneObjects())
        {
            string clean = StripConvention(go.name);
            if (clean == go.name) continue;
            Undo.RecordObject(go, "VTT: remover prefixos");
            go.name = clean;
            EditorUtility.SetDirty(go);
            n++;
        }
        Debug.Log($"[VTT] Prefixos removidos de {n} objeto(s).");
    }

    [MenuItem("VTT/Adicionar marcador aos selecionados", false, 20)]
    public static void AddMarkerToSelection()
    {
        foreach (var go in Selection.gameObjects)
        {
            if (go.GetComponent<VttMarker>() != null) continue;
            var marker = Undo.AddComponent<VttMarker>(go);
            if (go.GetComponent<Light>() != null) marker.type = VttType.Light;
        }
    }

    [MenuItem("VTT/Adicionar marcador aos selecionados", true)]
    static bool AddMarkerValidate() => Selection.gameObjects.Length > 0;

    [MenuItem("VTT/Detectar marcadores pelos nomes", false, 21)]
    public static void DetectFromNames()
    {
        int n = 0;
        foreach (var go in AllSceneObjects())
        {
            var m = NameRx.Match(go.name);
            if (!m.Success || !m.Groups["prefix"].Success) continue;
            if (!VttMarker.TryGetTypeFromPrefix(m.Groups["prefix"].Value, out var type)) continue;
            var marker = go.GetComponent<VttMarker>();
            if (marker == null) marker = Undo.AddComponent<VttMarker>(go);
            else Undo.RecordObject(marker, "VTT: detectar marcadores");
            marker.type = type;
            foreach (var raw in m.Groups["params"].Value.Split(','))
            {
                string tok = raw.Trim().ToLowerInvariant();
                switch (tok)
                {
                    case "open": marker.doorState = VttDoorState.Open; break;
                    case "closed": marker.doorState = VttDoorState.Closed; break;
                    case "locked": marker.doorState = VttDoorState.Locked; break;
                    case "destroyed": marker.doorState = VttDoorState.Destroyed; break;
                    case "flicker": marker.lightAnimation = VttLightAnimation.Flicker; break;
                    case "pulse": marker.lightAnimation = VttLightAnimation.Pulse; break;
                    case "strobe": marker.lightAnimation = VttLightAnimation.Strobe; break;
                    case "spot": marker.lightType = VttLightType.Spot; break;
                    case "directional": marker.lightType = VttLightType.Directional; break;
                    case "cave": marker.reverbPreset = VttReverbPreset.Cave; break;
                    case "carpet": marker.reverbPreset = VttReverbPreset.Carpet; break;
                    case "metal": marker.reverbPreset = VttReverbPreset.Metal; break;
                    case "hall": marker.reverbPreset = VttReverbPreset.Hall; break;
                    case "bathroom": marker.reverbPreset = VttReverbPreset.Bathroom; break;
                    case "forest": marker.reverbPreset = VttReverbPreset.Forest; break;
                    case "curtains": marker.curtainsClosed = true; break;
                    case "hidden": marker.gmOnly = true; break;
                    case "swing=-1": marker.invertSwing = true; break;
                }
            }
            EditorUtility.SetDirty(go);
            n++;
        }
        Debug.Log($"[VTT] {n} marcador(es) detectados a partir dos nomes.");
    }

    [MenuItem("VTT/Validar marcadores", false, 40)]
    public static void Validate()
    {
        var markers = FindMarkers();
        int warnings = 0;
        foreach (var mk in markers)
        {
            var go = mk.gameObject;
            bool needsMesh = mk.type == VttType.Wall || mk.type == VttType.Door || mk.type == VttType.Window ||
                             mk.type == VttType.Collider || mk.type == VttType.Water || mk.type == VttType.Mirror ||
                             mk.type == VttType.Glass;
            if (needsMesh && go.GetComponent<MeshFilter>() == null && go.GetComponent<SkinnedMeshRenderer>() == null)
            {
                Debug.LogWarning($"[VTT] {go.name}: tipo {mk.type} normalmente precisa de uma malha.", go);
                warnings++;
            }
            if (mk.type == VttType.Sound && string.IsNullOrEmpty(mk.soundUrl))
            {
                Debug.LogWarning($"[VTT] {go.name}: som sem URL.", go);
                warnings++;
            }
            if (go.transform.lossyScale.x < 0 || go.transform.lossyScale.y < 0 || go.transform.lossyScale.z < 0)
            {
                Debug.LogWarning($"[VTT] {go.name}: escala negativa pode inverter normais no glTF.", go);
                warnings++;
            }
        }
        Debug.Log($"[VTT] {markers.Length} marcador(es), {warnings} aviso(s).");
    }
    // ------------------------------------------------------------------ exportação da cena inteira
    /// <summary>
    /// Exporta TODOS os objetos raiz da cena aberta num único .vttmap (GLB). Cada objeto raiz vira um
    /// item editável no VTT; VttMarker vira porta/luz/nota/etc.; VttSceneSettings vira as
    /// configurações (céu, hora, grade, névoa); câmeras viram shots do Diretor.
    /// Usa UnityGLTF ou glTFast (o que estiver instalado) via reflexão.
    /// </summary>
    [MenuItem("VTT/Exportar cena inteira (.vttmap)", false, 60)]
    public static void ExportWholeScene()
    {
        var scene = UnityEngine.SceneManagement.SceneManager.GetActiveScene();
        string path = EditorUtility.SaveFilePanel("Exportar cena VTT", "", scene.name + ".vttmap", "vttmap");
        if (string.IsNullOrEmpty(path)) return;

        ApplyNaming();
        GameObject settingsNode = null;
        var settings = Object.FindObjectsOfType<VttSceneSettings>().FirstOrDefault();
        if (settings != null) settingsNode = new GameObject(settings.BuildNodeName(scene.name));
        var roots = scene.GetRootGameObjects().Where(g => g.activeInHierarchy).ToList();
        if (settingsNode != null && !roots.Contains(settingsNode)) roots.Add(settingsNode);
        string glb = Path.ChangeExtension(path, ".glb");

        void Finish(bool ok)
        {
            if (settingsNode != null) Object.DestroyImmediate(settingsNode);
            if (!ok || !File.Exists(glb))
            {
                EditorUtility.DisplayDialog("VTT", "Não foi possível exportar. Instale o UnityGLTF (github.com/KhronosGroup/UnityGLTF) ou o glTFast (com.unity.cloud.gltfast) pelo Package Manager.", "OK");
                return;
            }
            if (File.Exists(path)) File.Delete(path);
            File.Move(glb, path);
            Debug.Log("[VTT] Cena exportada: " + path + " — no VTT use Cenas > Importar cena 3D.");
            EditorUtility.RevealInFinder(path);
        }

        try
        {
            if (TryUnityGltf(roots, glb)) { Finish(true); return; }
            var task = StartGltfast(roots, glb);
            if (task == null) { Finish(false); return; }
            // glTFast é assíncrono: espera terminar sem travar a thread principal do editor
            EditorApplication.CallbackFunction poll = null;
            poll = () =>
            {
                if (!task.IsCompleted) return;
                EditorApplication.update -= poll;
                if (task.IsFaulted) Debug.LogError("[VTT] glTFast: " + task.Exception);
                Finish(!task.IsFaulted);
            };
            EditorApplication.update += poll;
        }
        catch (Exception e)
        {
            Debug.LogError("[VTT] Falha ao exportar: " + e);
            Finish(false);
        }
    }

    static Type FindType(string fullName)
    {
        foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
        {
            var t = asm.GetType(fullName, false);
            if (t != null) return t;
        }
        return null;
    }

    /// <summary>UnityGLTF: new GLTFSceneExporter(Transform[], ExportContext/ExportOptions).SaveGLB(dir, name)</summary>
    internal static bool TryUnityGltf(List<GameObject> roots, string glbPath)
    {
        var exporterType = FindType("UnityGLTF.GLTFSceneExporter");
        if (exporterType == null) return false;
        var transforms = roots.Select(g => g.transform).ToArray();
        foreach (var ctor in exporterType.GetConstructors())
        {
            var ps = ctor.GetParameters();
            if (ps.Length < 1 || ps[0].ParameterType != typeof(Transform[])) continue;
            var args = new object[ps.Length];
            args[0] = transforms;
            bool ok = true;
            for (int i = 1; i < ps.Length; i++)
            {
                var pt = ps[i].ParameterType;
                if (ps[i].HasDefaultValue) args[i] = ps[i].DefaultValue;
                else if (pt.IsClass && pt.GetConstructor(Type.EmptyTypes) != null) args[i] = Activator.CreateInstance(pt);
                else { ok = false; break; }
            }
            if (!ok) continue;
            var exporter = ctor.Invoke(args);
            var save = exporterType.GetMethod("SaveGLB", new[] { typeof(string), typeof(string) });
            if (save == null) return false;
            save.Invoke(exporter, new object[] { Path.GetDirectoryName(glbPath), Path.GetFileNameWithoutExtension(glbPath) });
            return File.Exists(glbPath);
        }
        return false;
    }

    /// <summary>glTFast: new GameObjectExport(); AddScene(GameObject[]); SaveToFileAndDispose(path) → Task</summary>
    internal static System.Threading.Tasks.Task StartGltfast(List<GameObject> roots, string glbPath)
    {
        var exportType = FindType("GLTFast.Export.GameObjectExport");
        if (exportType == null) return null;
        var ctor = exportType.GetConstructors().OrderBy(c => c.GetParameters().Length).First();
        var ctorArgs = ctor.GetParameters().Select(p => p.HasDefaultValue ? p.DefaultValue : null).ToArray();
        var exporter = ctor.Invoke(ctorArgs);
        var add = exportType.GetMethods().FirstOrDefault(m => m.Name == "AddScene" && m.GetParameters().Length >= 1 && m.GetParameters()[0].ParameterType == typeof(GameObject[]));
        var save = exportType.GetMethods().FirstOrDefault(m => m.Name == "SaveToFileAndDispose" && m.GetParameters().Length >= 1 && m.GetParameters()[0].ParameterType == typeof(string));
        if (add == null || save == null) return null;
        var addArgs = add.GetParameters().Select(p => p.HasDefaultValue ? p.DefaultValue : null).ToArray();
        addArgs[0] = roots.ToArray();
        add.Invoke(exporter, addArgs);
        var saveArgs = save.GetParameters().Select(p => p.HasDefaultValue ? p.DefaultValue : null).ToArray();
        saveArgs[0] = glbPath;
        return save.Invoke(exporter, saveArgs) as System.Threading.Tasks.Task;
    }
}
#endif
