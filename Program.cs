using System;
using System.Diagnostics;
using System.Drawing;
using System.Net;
using System.Threading.Tasks;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("자리봄")]
[assembly: System.Reflection.AssemblyProduct("자리봄")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("1.0.0")]

partial class Jaribom : Form
{
    const string SearchUrl = "https://www.korail.com/ticket/search/general";
    const string DownloadUrl = "https://jaribom-remote.example/download";
    const string RuntimeUrl = "https://developer.microsoft.com/microsoft-edge/webview2/#download-the-webview2-runtime";
    readonly string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Jaribom");
    string topic;
    bool existing;
    readonly string assets = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app");
    readonly WebView2 dashboard = new WebView2 { Dock = DockStyle.Fill };
    static readonly Icon AppIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Information;
    readonly NotifyIcon tray = new NotifyIcon { Text = "자리봄", Icon = AppIcon };
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    CoreWebView2Environment environment;

    [STAThread]
    static void Main()
    {
        bool first;
        using (var instance = new System.Threading.Mutex(true, @"Local\JaribomDesktop", out first)) {
            if (!first) { MessageBox.Show("이미 실행 중인 자리봄 창을 이용하세요."); return; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Jaribom());
        }
    }

    readonly string entry;
    Jaribom(string page = "family.html")
    {
        entry = "https://jaribom.test/" + page;
        Text = "자리봄  ·  KTX 빈자리 알림";
        Icon = AppIcon;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1150, 810);
        MinimumSize = new Size(500, 610);
        Controls.Add(dashboard);
        Shown += Initialize;
        tray.Click += delegate { WindowState = FormWindowState.Normal; Activate(); };
        FormClosed += delegate { tray.Dispose(); };
    }

    async void Initialize(object sender, EventArgs e)
    {
        try
        {
            Directory.CreateDirectory(profile);
            string topicFile = Path.Combine(profile, "topic.txt");
            if (!File.Exists(topicFile)) File.WriteAllText(topicFile, "ktx-" + Guid.NewGuid().ToString("N"));
            topic = File.ReadAllText(topicFile).Trim();
            if (!System.Text.RegularExpressions.Regex.IsMatch(topic, "^ktx-[a-f0-9]{32}$"))
                throw new InvalidDataException("알림 주제 설정을 확인해 주세요.");
            var data = Path.Combine(profile, "WebView");
            // 화면이 한 번이라도 열린 PC만 기존 설치로 본다.
            existing = Directory.Exists(Path.Combine(data, "EBWebView"));
            environment = await CoreWebView2Environment.CreateAsync(null, data);
            await dashboard.EnsureCoreWebView2Async(environment);
            var core = dashboard.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.SetVirtualHostNameToFolderMapping("jaribom.test", assets, CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting += delegate(object o, CoreWebView2NavigationStartingEventArgs a) {
                if (a.Uri != entry) a.Cancel = true;
            };
            core.NewWindowRequested += delegate(object o, CoreWebView2NewWindowRequestedEventArgs a) { a.Handled = true; };
            core.WebMessageReceived += DashboardMessage;
            core.Navigate(entry);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (MessageBox.Show("자리봄을 열려면 Microsoft Edge WebView2 Runtime이 필요합니다.\nMicrosoft 다운로드 페이지를 열까요?\n\n설치한 뒤 자리봄을 다시 실행하세요.",
                                "자리봄", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                Process.Start(new ProcessStartInfo(RuntimeUrl) { UseShellExecute = true });
            Close();
        }
        catch (Exception ex) { MessageBox.Show("화면을 열 수 없습니다.\n" + ex.Message); Close(); }
    }

    void Alert(string title, string text)
    {
        tray.Visible = true;
        tray.ShowBalloonTip(8000, title, text, ToolTipIcon.Info);
    }

    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern uint SetThreadExecutionState(uint flags);
    const uint KeepSetting = 0x80000000, SystemRequired = 0x00000001;

    void ReportError(string error, bool retry = false)
    {
        if (!IsDisposed && !Disposing)
            dashboard.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { error = error, retry = retry }));
    }

    async Task Publish(string message, string destination, string requestId = null, bool replyOnly = false)
    {
        // 전송 실패는 두 번 더 시도한다. 여정 응답은 휴대폰이 16초만 기다리므로 한 번만 보낸다.
        bool delivered = false;
        for (int attempt = 0; attempt < (replyOnly ? 1 : 3) && !delivered; attempt++) {
            if (attempt > 0) await Task.Delay(attempt * 5000);
            delivered = await Send(message, destination, replyOnly);
        }
        if (!replyOnly && !IsDisposed && !Disposing)
            dashboard.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { pushed = delivered, requestId = requestId }));
    }

    async Task<bool> Send(string message, string destination, bool replyOnly)
    {
        try
        {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            using (var client = new WebClient())
            {
                client.Encoding = Encoding.UTF8;
                if (replyOnly) {
                    client.Headers["X-Cache"] = "no";
                    client.Headers["X-Firebase"] = "no";
                } else {
                    client.Headers["Click"] = SearchUrl;
                    client.Headers["Title"] = "KTX | Jaribom";
                    client.Headers["Priority"] = "high";
                }
                var upload = client.UploadStringTaskAsync(new Uri("https://ntfy.sh/" + destination), "POST", message);
                if (await Task.WhenAny(upload, Task.Delay(15000)) != upload) {
                    client.CancelAsync();
                    return false;
                }
                var reply = await upload;
                var ack = json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(reply);
                return ack.ContainsKey("id") && (string)ack["topic"] == destination && (string)ack["message"] == message;
            }
        }
        catch (Exception) { return false; }
    }

    public class Delivery {
        public string destination {get;set;}
        public string requestId {get;set;}
        public string message {get;set;}
    }

    async void DashboardMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != entry) return;
        try
        {
            string msg = e.TryGetWebMessageAsString();
            if (msg == "book") Process.Start(new ProcessStartInfo(SearchUrl) { UseShellExecute = true });
            else if (msg == "update") Process.Start(new ProcessStartInfo(DownloadUrl) { UseShellExecute = true });
            else if (msg == "awake:on") SetThreadExecutionState(KeepSetting | SystemRequired);
            else if (msg == "awake:off") SetThreadExecutionState(KeepSetting);
            else if (msg == "topic") dashboard.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { topic = topic }));
            else if (msg == "profiles") {
                string path = Path.Combine(profile,"remote-slots.txt");
                var slots = File.Exists(path) ? File.ReadAllLines(path) : new string[0];
                dashboard.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { ownerTopic = topic, slots = slots, existing = existing, version = Application.ProductVersion }));
            }
            else if (msg.StartsWith("reply:") && msg.Length < 4000) {
                var reply = json.Deserialize<Delivery>(msg.Substring(6));
                if (!System.Text.RegularExpressions.Regex.IsMatch(reply.destination ?? "", @"\Ajbr-[a-f0-9]{32}\z") ||
                    !System.Text.RegularExpressions.Regex.IsMatch(reply.message ?? "", @"\Ar1\.[A-Za-z0-9+/=]{40,3800}\z")) return;
                await Publish(reply.message, reply.destination, null, true);
            }
            else if (msg.StartsWith("notice:")) Alert("자리봄 · KTX", msg.Substring(7, Math.Min(msg.Length - 7, 220)));
            else if (msg.StartsWith("push:") && msg.Length < 500) await Publish(msg.Substring(5), topic);
            else if (msg.StartsWith("deliver:") && msg.Length < 1200) {
                var delivery = json.Deserialize<Delivery>(msg.Substring(8));
                if (String.IsNullOrEmpty(delivery.message) || delivery.message.Length > 500 ||
                    !System.Text.RegularExpressions.Regex.IsMatch(delivery.destination ?? "", @"\Aktx-[a-f0-9]{32}\z")) return;
                await Publish(delivery.message, delivery.destination, delivery.requestId);
            }
            else if (msg.StartsWith("check:") && msg.Length < 30000)
            {
                // 외부 화면을 읽는 좌석 조회 모듈은 공개 저장소에 넣지 않았다. README의 공개 범위를 참고한다.
                ReportError("공개 저장소에는 좌석 조회 모듈이 없습니다. 알림 체험을 이용하세요.");
            }
        }
        catch (Exception ex) { ReportError("알림 실행 오류 · " + ex.Message); }
    }
}
