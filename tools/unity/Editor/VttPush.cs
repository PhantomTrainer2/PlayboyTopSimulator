// VTT Engine — envio direto do Unity para a mesa (sem salvar/arrastar arquivos).
//
// 1. No VTT (mestre): Biblioteca > "Conectar Blender / Unity" > Copiar link.
// 2. No Unity: menu "VTT > Configurar envio para a mesa…", cole o link e teste.
// 3. "VTT > Enviar cena para o VTT" (cena inteira) ou "VTT > Enviar selecionados como objeto".
//    O mestre recebe um aviso na mesa e escolhe: nova cena, na cena atual ou como objeto.
//
// Requer UnityGLTF ou glTFast instalado (o mesmo usado por "Exportar cena inteira").
#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Networking;
using Object = UnityEngine.Object;

public class VttPushWindow : EditorWindow
{
    const string LinkPref = "VTT.PushLink";
    const string ModePref = "VTT.PushMode";
    static readonly string[] Modes = { "scene", "map", "object" };
    static readonly string[] ModeLabels = { "Nova cena", "Na cena atual", "Objeto" };
    string _link;
    int _mode;
    string _status = "";

    public static string Link { get => EditorPrefs.GetString(LinkPref, ""); set => EditorPrefs.SetString(LinkPref, value ?? ""); }
    public static string Mode { get => EditorPrefs.GetString(ModePref, "scene"); set => EditorPrefs.SetString(ModePref, value ?? "scene"); }

    [MenuItem("VTT/Configurar envio para a mesa…", false, 80)]
    public static void Open()
    {
        var w = GetWindow<VttPushWindow>(true, "Enviar para o VTT");
        w._link = Link;
        w._mode = Math.Max(0, Array.IndexOf(Modes, Mode));
        w.minSize = new Vector2(460, 170);
    }

    void OnGUI()
    {
        EditorGUILayout.HelpBox("Cole o link gerado no VTT (Biblioteca > Conectar Blender / Unity). Guarde-o como uma senha.", MessageType.Info);
        _link = EditorGUILayout.TextField("Link de envio", _link);
        _mode = EditorGUILayout.Popup("Chegar como", _mode, ModeLabels);
        EditorGUILayout.BeginHorizontal();
        if (GUILayout.Button("Salvar")) { Link = _link.Trim(); Mode = Modes[_mode]; _status = "Salvo."; }
        if (GUILayout.Button("Testar conexão")) { Link = _link.Trim(); Mode = Modes[_mode]; Test(s => { _status = s; Repaint(); }); }
        EditorGUILayout.EndHorizontal();
        if (!string.IsNullOrEmpty(_status)) EditorGUILayout.LabelField(_status, EditorStyles.wordWrappedLabel);
    }

    static string PushUrl(string name, string mode)
    {
        var link = Link.Trim();
        if (string.IsNullOrEmpty(link) || !link.Contains("/push") || !link.Contains("key=")) throw new Exception("Configure o link em VTT > Configurar envio para a mesa…");
        var sep = link.Contains("?") ? "&" : "?";
        return link + sep + "name=" + UnityWebRequest.EscapeURL(name) + "&mode=" + mode + "&from=Unity";
    }

    static void Test(Action<string> done)
    {
        UnityWebRequest req;
        try { req = UnityWebRequest.Get(Link.Trim()); }
        catch (Exception e) { done("Link inválido: " + e.Message); return; }
        var op = req.SendWebRequest();
        EditorApplication.CallbackFunction poll = null;
        poll = () =>
        {
            if (!op.isDone) return;
            EditorApplication.update -= poll;
            done(req.result == UnityWebRequest.Result.Success ? "✔ Conectado: " + req.downloadHandler.text : "✖ " + req.error + " " + req.downloadHandler?.text);
            req.Dispose();
        };
        EditorApplication.update += poll;
    }

    [MenuItem("VTT/Enviar cena para o VTT", false, 81)]
    public static void PushScene()
    {
        var scene = UnityEngine.SceneManagement.SceneManager.GetActiveScene();
        VttExportHelper.ApplyNaming();
        GameObject settingsNode = null;
        var settings = Object.FindObjectsOfType<VttSceneSettings>().FirstOrDefault();
        if (settings != null) settingsNode = new GameObject(settings.BuildNodeName(scene.name));
        var roots = scene.GetRootGameObjects().Where(g => g.activeInHierarchy).ToList();
        if (settingsNode != null && !roots.Contains(settingsNode)) roots.Add(settingsNode);
        var mode = Mode == "object" ? "scene" : Mode;
        Push(roots, scene.name, mode, () => { if (settingsNode != null) Object.DestroyImmediate(settingsNode); });
    }

    [MenuItem("VTT/Enviar selecionados como objeto", false, 82)]
    public static void PushSelected()
    {
        var sel = Selection.gameObjects.Where(g => g.activeInHierarchy).ToList();
        if (sel.Count == 0) { EditorUtility.DisplayDialog("VTT", "Selecione um ou mais objetos na Hierarchy.", "OK"); return; }
        VttExportHelper.ApplyNaming();
        Push(sel, sel[0].name, "object", null);
    }

    static void Push(List<GameObject> roots, string baseName, string mode, Action cleanup)
    {
        string glb = Path.Combine(Path.GetTempPath(), "vtt_push_" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".glb");
        void Upload(bool ok)
        {
            cleanup?.Invoke();
            if (!ok || !File.Exists(glb)) { EditorUtility.DisplayDialog("VTT", "Não foi possível exportar. Instale o UnityGLTF ou o glTFast pelo Package Manager.", "OK"); return; }
            string url;
            try { url = PushUrl(baseName + ".vttmap", mode); }
            catch (Exception e) { EditorUtility.DisplayDialog("VTT", e.Message, "OK"); File.Delete(glb); return; }
            var bytes = File.ReadAllBytes(glb);
            File.Delete(glb);
            var req = new UnityWebRequest(url, "POST") { uploadHandler = new UploadHandlerRaw(bytes), downloadHandler = new DownloadHandlerBuffer() };
            req.SetRequestHeader("Content-Type", "application/octet-stream");
            var op = req.SendWebRequest();
            EditorApplication.CallbackFunction poll = null;
            poll = () =>
            {
                EditorUtility.DisplayProgressBar("VTT", "Enviando para a mesa…", req.uploadProgress);
                if (!op.isDone) return;
                EditorApplication.update -= poll;
                EditorUtility.ClearProgressBar();
                if (req.result == UnityWebRequest.Result.Success)
                {
                    var delivered = req.downloadHandler.text.Contains("\"delivered\":0") ? " (nenhum mestre online agora — ficou na biblioteca)" : " — o mestre escolhe como importar na mesa.";
                    Debug.Log("[VTT] Enviado: " + baseName + " (" + bytes.Length / 1024 + " KB)" + delivered);
                }
                else EditorUtility.DisplayDialog("VTT", "Falha ao enviar: " + req.error + "\n" + req.downloadHandler?.text, "OK");
                req.Dispose();
            };
            EditorApplication.update += poll;
        }
        try
        {
            if (VttExportHelper.TryUnityGltf(roots, glb)) { Upload(true); return; }
            var task = VttExportHelper.StartGltfast(roots, glb);
            if (task == null) { Upload(false); return; }
            EditorApplication.CallbackFunction wait = null;
            wait = () =>
            {
                if (!task.IsCompleted) return;
                EditorApplication.update -= wait;
                if (task.IsFaulted) Debug.LogError("[VTT] glTFast: " + task.Exception);
                Upload(!task.IsFaulted);
            };
            EditorApplication.update += wait;
        }
        catch (Exception e)
        {
            Debug.LogError("[VTT] Falha ao exportar: " + e);
            Upload(false);
        }
    }
}
#endif
