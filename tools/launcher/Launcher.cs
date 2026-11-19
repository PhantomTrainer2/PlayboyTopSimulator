// PlayboyTop Simulator — lançador para Windows (V7, item 0).
// Dois cliques: confere o Node.js, instala as dependências na 1ª vez, sobe o servidor da mesa, abre o navegador e
// (se o cloudflared estiver instalado) abre o túnel de internet e mostra o link para os jogadores.
// Fechar esta janela desliga a mesa.
// Compilar: powershell -ExecutionPolicy Bypass -File tools/launcher/build.ps1   (gera "PlayboyTop Simulator.exe" na raiz)
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

static class Launcher
{
    static int PORT = 3000;
    static Process server, tunnel;
    static bool stopped;

    /** Porta: --port N (ou --port=N), depois a variável PORT (mesmo padrão do servidor e do share.js); senão 3000. */
    static int ReadPort(string[] args)
    {
        int p = 0;
        for (int i = 0; i < args.Length; i++)
        {
            string a = args[i];
            if (a == "--port" && i + 1 < args.Length && int.TryParse(args[i + 1], out p) && p > 0 && p < 65536) return p;
            if (a.StartsWith("--port=") && int.TryParse(a.Substring(7), out p) && p > 0 && p < 65536) return p;
        }
        string env = Environment.GetEnvironmentVariable("PORT");
        if (!string.IsNullOrEmpty(env) && int.TryParse(env, out p) && p > 0 && p < 65536) return p;
        return 3000;
    }

    static int Main(string[] args)
    {
        PORT = ReadPort(args);
        try { Console.OutputEncoding = Encoding.UTF8; } catch { }
        Console.Title = "PlayboyTop Simulator — mesa ligada (feche esta janela para desligar)";
        string root = AppDomain.CurrentDomain.BaseDirectory;
        Directory.SetCurrentDirectory(root);
        Say(ConsoleColor.Magenta, "\n  🎲  PlayboyTop Simulator\n");

        if (!File.Exists(Path.Combine(root, "server", "index.js")))
            return Fail("Não achei a pasta \"server\" ao lado deste programa. Deixe o .exe dentro da pasta do projeto.");

        string node = FindNode(root);
        if (node == null)
            return Fail("Node.js não encontrado.\n  Instale a versão LTS em https://nodejs.org (ou rode: winget install OpenJS.NodeJS.LTS)\n  e abra este programa de novo.");
        Say(ConsoleColor.DarkGray, "  Node.js: " + node);

        if (!Directory.Exists(Path.Combine(root, "node_modules")))
        {
            Say(ConsoleColor.Yellow, "  Primeira vez: instalando as dependências (precisa de internet, leva 1–2 minutos)...");
            string npm = Path.Combine(Path.GetDirectoryName(node), "npm.cmd");
            if (!File.Exists(npm)) npm = "npm.cmd";
            int code = Run("cmd.exe", "/c \"\"" + npm + "\" install --no-audit --no-fund\"", root);
            if (code != 0 || !Directory.Exists(Path.Combine(root, "node_modules")))
                return Fail("A instalação das dependências falhou (código " + code + "). Confira a internet e tente de novo.");
        }

        Console.CancelKeyPress += delegate { Stop(); };
        AppDomain.CurrentDomain.ProcessExit += delegate { Stop(); };

        if (Alive())
            Say(ConsoleColor.Yellow, "  A mesa já estava ligada nesta máquina (porta " + PORT + "): usando a que está aberta.");
        else
        {
            if (!PortFree(PORT))
                return Fail("A porta " + PORT + " já está em uso por outro programa (que não é a mesa).\n  Feche esse programa, ou abra a mesa em outra porta: --port 3001 (ou defina a variável PORT).");
            Say(ConsoleColor.Cyan, "  Ligando a mesa...");
            server = Start(node, "server/index.js", root);
            for (int i = 0; i < 120 && !Alive(); i++)
            {
                if (server.HasExited) return Fail("O servidor fechou ao iniciar (veja a mensagem acima). A porta " + PORT + " pode estar em uso por outro programa.");
                Thread.Sleep(250);
            }
            if (!Alive()) return Fail("O servidor não respondeu em 30 s.");
        }

        Say(ConsoleColor.Green, "\n  ✅ Mesa ligada: http://localhost:" + PORT);
        if (Array.IndexOf(args, "--teste") >= 0) { Stop(false); Say(ConsoleColor.Green, "  [teste] ok"); return 0; } // sem navegador nem túnel
        try { Process.Start("http://localhost:" + PORT); } catch { Say(ConsoleColor.Yellow, "  Abra no navegador: http://localhost:" + PORT); }

        DropTunnelFile(root); // link de uma sessão anterior não vale mais
        if (FindCloudflared() != null)
        {
            Say(ConsoleColor.Cyan, "\n  Abrindo o link de internet para os jogadores (túnel gratuito da Cloudflare)...");
            tunnel = Start(node, "tools/share.js --port " + PORT, root);
        }
        else
        {
            Say(ConsoleColor.Yellow, "\n  Para jogar pela INTERNET instale o cloudflared uma vez (abra o Prompt de Comando e rode):");
            Say(ConsoleColor.White, "      winget install --id Cloudflare.cloudflared");
            Say(ConsoleColor.Yellow, "  e abra este programa de novo. Na mesma rede Wi-Fi, use o link \"Rede local\" do botão ✉️ Convidar.");
        }

        Say(ConsoleColor.DarkGray, "\n  Deixe esta janela aberta enquanto jogam. Para desligar a mesa, feche a janela.\n");
        while (true)
        {
            Thread.Sleep(1000);
            if (server != null && server.HasExited) { Say(ConsoleColor.Red, "  O servidor da mesa parou."); break; }
        }
        Stop();
        Pause();
        return 0;
    }

    /** true se a porta está livre para a mesa (nenhum outro programa escutando nela). */
    static bool PortFree(int port)
    {
        TcpListener l = null;
        try { l = new TcpListener(IPAddress.Any, port); l.Start(); return true; }
        catch { return false; }
        finally { try { if (l != null) l.Stop(); } catch { } }
    }

    /** Espera uma tecla só quando há um teclado de verdade; com stdin redirecionado (automação, scripts) não trava. */
    static void Pause()
    {
        try
        {
            if (Console.IsInputRedirected) return;
            Console.WriteLine("  Aperte uma tecla para fechar.");
            Console.ReadKey(true);
        }
        catch { }
    }

    static string FindNode(string root)
    {
        string local = Path.Combine(root, "runtime", "node.exe"); // Node portátil opcional junto do projeto
        if (File.Exists(local)) return local;
        string path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string dir in path.Split(';'))
        {
            try { string p = Path.Combine(dir.Trim().Trim('"'), "node.exe"); if (File.Exists(p)) return p; } catch { }
        }
        string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string guess = Path.Combine(pf, "nodejs", "node.exe");
        return File.Exists(guess) ? guess : null;
    }

    static string FindCloudflared()
    {
        string env = Environment.GetEnvironmentVariable("CLOUDFLARED_PATH");
        if (!string.IsNullOrEmpty(env) && File.Exists(env)) return env;
        string path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string dir in path.Split(';'))
        {
            try { string p = Path.Combine(dir.Trim().Trim('"'), "cloudflared.exe"); if (File.Exists(p)) return p; } catch { }
        }
        string[] guesses = {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "cloudflared", "cloudflared.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "cloudflared", "cloudflared.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WinGet", "Links", "cloudflared.exe"),
        };
        foreach (string g in guesses) if (File.Exists(g)) return g;
        return null;
    }

    static bool Alive()
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + PORT + "/api/info");
            req.Timeout = 1500;
            using (var res = (HttpWebResponse)req.GetResponse()) return res.StatusCode == HttpStatusCode.OK;
        }
        catch { return false; }
    }

    static Process Start(string exe, string args, string dir)
    {
        var psi = new ProcessStartInfo(exe, args) { WorkingDirectory = dir, UseShellExecute = false };
        psi.EnvironmentVariables["PORT"] = PORT.ToString();
        return Process.Start(psi);
    }

    static int Run(string exe, string args, string dir)
    {
        var p = Start(exe, args, dir);
        p.WaitForExit();
        return p.ExitCode;
    }

    /** graceful: Ctrl+C / fechar a janela já chegam ao servidor (ele grava as mesas e sai sozinho); espera até 8 s antes de forçar. */
    static void Stop(bool graceful = true)
    {
        if (stopped) return;
        stopped = true;
        try
        {
            if (server != null && !server.HasExited)
            {
                if (!graceful || !server.WaitForExit(8000)) KillTree(server);
            }
        }
        catch { }
        KillTree(tunnel); // share.js + cloudflared: mata a árvore inteira (senão o cloudflared fica rodando sozinho)
        DropTunnelFile(AppDomain.CurrentDomain.BaseDirectory);
    }

    static void KillTree(Process p)
    {
        try
        {
            if (p == null || p.HasExited) return;
            var k = Process.Start(new ProcessStartInfo("taskkill", "/PID " + p.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true });
            k.StandardOutput.ReadToEnd(); k.StandardError.ReadToEnd();
            k.WaitForExit(5000);
            if (!p.HasExited) p.Kill();
        }
        catch { try { if (p != null && !p.HasExited) p.Kill(); } catch { } }
    }

    /** data/tunnel-url.txt: o link de internet que a janela ✉️ Convidar mostra (gravado por tools/share.js). */
    static void DropTunnelFile(string root)
    {
        try { string f = Path.Combine(root, "data", "tunnel-url.txt"); if (File.Exists(f)) File.Delete(f); } catch { }
    }

    static void Say(ConsoleColor c, string text)
    {
        var old = Console.ForegroundColor;
        Console.ForegroundColor = c;
        Console.WriteLine(text);
        Console.ForegroundColor = old;
    }

    static int Fail(string msg)
    {
        Say(ConsoleColor.Red, "\n  ❌ " + msg + "\n");
        Pause();
        return 1;
    }
}
