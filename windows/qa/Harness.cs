using System;
using System.IO;
using System.Reflection;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Threading.Tasks;
using System.Runtime.CompilerServices;
using System.Net;
using System.Text;

namespace Review {
 internal class Program {
    static string root;
    static Assembly app;
    static Type frame;
    static Uri site;
    static Window window;
    static dynamic web;
    static readonly BindingFlags Flags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Static;
    static int result=1;
    static void Log(string line) { File.AppendAllText(Path.Combine(root,"report.txt"),line+"\n"); }
    static void Check(bool ok,string name) {if(!ok)throw new Exception("FAILED "+name);Log("PASS "+name);}
    static object Call(Type t,object obj,string name,params object[] args) {return t.GetMethod(name,Flags).Invoke(obj,args);}
    static void Fail(Exception ex) {
       for(;ex!=null;ex=ex.InnerException)Log("ERROR "+ex.GetType().FullName+" "+ex.Message+" "+ex.StackTrace);
    }
    [STAThread]
    static int Main(string[] args) {
       root=args[1];Directory.CreateDirectory(root);
       try{
         site=new Uri(args[2]);
         if(site.Host!="127.0.0.1")throw new Exception("Only loopback");
         app=Assembly.LoadFrom(args[0]);
         var entry=app.GetType("Tiltich.Entry");
         var origin=new Uri((string)entry.GetField("Address",Flags).GetRawConstantValue());
         Check(origin.AbsoluteUri=="https://tiltich-smart-farm.nosh-6705.chatgpt.site/" && app.GetName().Version.Major==30,"release binary v30 points only to the existing Tiltich shared URL");
         Call(app.GetType("Tiltich.Runtime"),null,"Prepare",Path.Combine(root,"Disposable"));
         frame=app.GetType("Tiltich.FarmWindow");
         Log("PASS release embedded SDK and native loader started in a new profile");
         foreach(string url in new[]{origin.AbsoluteUri,origin+"signin-with-chatgpt?return_to=%2F","https://auth.openai.com/"})
            if(!(bool)Call(frame,null,"TrustedPage",new Uri(url),origin))throw new Exception("trusted origin missing");
         foreach(string url in new[]{"file:///C:/unused","http://"+origin.Host+"/","https://"+origin.Host+".invalid/","https://"+origin.Host+":88/","https://example.test@"+origin.Host+"/","https://fakeopenai.com/","data:text/html,test"})
            if((bool)Call(frame,null,"TrustedPage",new Uri(url),origin))throw new Exception("bad origin admitted");
         Log("PASS exact origin and identity destinations accepted, non-HTTPS, spoofed host, credentials, ports, file and data rejected");
         foreach(string login in new[]{"https://accounts.google.com/","https://bwtlgsdlayafxletkvja.supabase.co/auth/v1/authorize?provider=google"}){
            var u=new Uri(login);Check((bool)Call(frame,null,"BrowserLogin",u) && !(bool)Call(frame,null,"TrustedPage",u,origin),"owner OAuth moves to the system browser before authentication");
         }
         var plan=(System.Diagnostics.ProcessStartInfo)Call(app.GetType("Tiltich.BrowserFarm"),null,"Plan");
         Check(plan.UseShellExecute ? plan.FileName==origin.AbsoluteUri : File.Exists(plan.FileName) && plan.Arguments=="--app="+origin.AbsoluteUri,"browser opens the fixed farm URL without any credentials or callback parameters");
         string link=Path.Combine(root,"Sample.lnk");
         Check((bool)Call(frame,null,"WriteShortcut",link,args[0],true) && File.Exists(link) && !(bool)Call(frame,null,"WriteShortcut",link,args[0],true),"shortcut created only inside test folder and existing shortcut protected");
         var a=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
         a.DispatcherUnhandledException+=(s,e)=>{Fail(e.Exception);e.Handled=true;a.Shutdown(1);};
         a.Startup+=async delegate {
            try {await Run();result=0;}
            catch(Exception ex){Fail(ex);}
            finally{if(window!=null)window.Close();a.Shutdown(result);}
         };
         return a.Run();
       } catch(Exception ex) {Fail(ex);return 1;}
    }
    static bool Failed(){return (bool)frame.GetProperty("IsFailed",Flags).GetValue(window,null);}
    static T Part<T>(string name) where T:FrameworkElement {
        return (T)((Grid)window.Content).FindName(name);
    }
    static async Task Show(string dir){
       window=(Window)Activator.CreateInstance(frame,Flags,null,new object[]{Path.Combine(root,dir),site},null);
       window.ShowInTaskbar=false;window.ShowActivated=false;window.WindowStartupLocation=WindowStartupLocation.Manual;
       window.WindowState=WindowState.Normal;window.Left=-16000;window.Top=-14000;window.Width=1260;window.Height=820;
       window.Show();
       for(int i=0;i<220;i++){
            if(Failed())throw new Exception("Desktop window displayed error. "+Part<TextBlock>("Hint").Text);
            object core=frame.GetProperty("Core",Flags).GetValue(window,null);
            if(core!=null && Part<StackPanel>("Status").Visibility==Visibility.Collapsed) { web=core;return; }
            await Task.Delay(100);
       }throw new TimeoutException("navigation");
    }
    static async Task<string> JS(string js){return await (Task<string>)web.ExecuteScriptAsync(js);}
    static async Task Until(string js,string label){
       for(int i=0;i<120;i++){
            try{if(await JS("Boolean("+js+")")=="true"){Log("PASS "+label);return;}}catch{}
            await Task.Delay(100);
       }
       string sample=await JS("document.body.innerText.slice(0,145)");
       throw new Exception("Timeout "+label+" "+sample);
    }
    static void ShotToolbar() {
        var bar=Part<Border>("Bar");
        var target=new RenderTargetBitmap((int)bar.ActualWidth,(int)bar.ActualHeight,96,96,PixelFormats.Pbgra32);
        target.Render(bar);
        var png=new PngBitmapEncoder();png.Frames.Add(BitmapFrame.Create(target));
        using(var output=File.Create(Path.Combine(root,"toolbar.png")))png.Save(output);
    }
    static async Task Screen(string name) {
        using(var file=File.Create(Path.Combine(root,name+".png"))){
           var fmt=web.GetType().Assembly.GetType("Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat");
           await (Task)web.CapturePreviewAsync(Enum.Parse(fmt,"Png"),file);
        }
    }
    static void Trigger(string button){
       Part<Button>(button).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
    }
    static async Task Run(){
        await Show("Disposable");
        await Until("document.querySelector('select[name=method]')","WebView2 rendered actual v30 anonymous sign-in");
        Check(Part<TextBlock>("Host").Text=="127.0.0.1" && Part<Button>("Browser").IsEnabled,"toolbar origin and browser option");
        await Until("!document.querySelector('option[value=email]') && document.querySelector('option[value=worker]')","v30 worker sign-in without legacy email option");
        ShotToolbar();await Screen("login");
        await JS("let s=document.querySelector('select[name=method]');s.value='worker';s.dispatchEvent(new Event('change',{bubbles:true}));");
        await Until("document.querySelector('input[name=pin][type=password]')","worker PIN form shows without a credential attempt");
        await Until("navigator.serviceWorker.controller","v30 service worker controls the window");
        using(var client=new WebClient()){client.Proxy=null;client.UploadData(new Uri(site,"testing/owner"),new byte[0]);}
        Trigger("Reload");
        await Until("document.querySelector('main') && !document.querySelector('select[name=method]')","simulated owner opens the farm");
        await JS("location.hash='Settings'");
        await Until("document.querySelector('.tea-settings') && document.querySelector('.theme-picker')","settings and rate management module loaded");
        await JS("Array.from(document.querySelectorAll('.theme-picker button')).find(b=>b.textContent.trim()==='Dark').click()");
        await Until("document.documentElement.dataset.theme==='dark' && getComputedStyle(document.body).backgroundColor==='rgb(17, 24, 20)'","matches v30 dark theme");
        await JS("location.hash='Tea/Deliveries'");
        await Until("location.hash==='#Tea/Deliveries' && document.body.innerText.includes('Payout Summary')","Tea weigh-in and Plucker Payout Summary");
        await Task.Delay(400);
        Check(Part<Button>("Back").IsEnabled,"back enabled after navigation");
        Trigger("Back");await Until("document.querySelector('.tea-settings')","native Back returns to settings");
        Trigger("Forward");await Until("location.hash==='#Tea/Deliveries'","native Forward returns to tea");
        Call(frame,window,"Zoom",1);
        dynamic view=frame.GetField("view",Flags).GetValue(window);
        Check(Math.Abs((double)view.ZoomFactor-1.1)<0.01,"native zoom in");
        Call(frame,window,"Zoom",0);
        Check(Math.Abs((double)view.ZoomFactor-1)<0.01,"native reset zoom");
        window.Width=850;window.Height=635;
        await Task.Delay(650);
        await Until("document.documentElement.scrollWidth<=innerWidth+1","tablet-size desktop reflow");
        window.Width=1260;window.Height=820;await Task.Delay(300);
        await Screen("farm");
        var dest=Path.Combine(root,"CSV");Directory.CreateDirectory(dest);
        web.Profile.DefaultDownloadFolderPath=dest;
        Check(web.Profile.DefaultDownloadFolderPath==dest,"CSV download path isolated");
        await JS("location.hash='Tea/Pluckers'");
        await Until("document.querySelector('.tp-export')","plucker CSV export available in desktop");
        await JS("document.querySelector('.tp-export').click()");
        for(int i=0;i<100 && Directory.GetFiles(dest,"*.csv").Length==0;i++)await Task.Delay(120);
        var csv=Directory.GetFiles(dest,"plucker-payout-*-all.csv");
        Check(csv.Length==1 && File.ReadAllText(csv[0]).Contains("TOTAL,") && File.ReadAllText(csv[0]).Contains("Plucker Name"),"actual WebView2 file download has payout header and TOTAL row");
        Trigger("Home");
        await Until("!location.hash && document.querySelector('main')","native Home");
        await Task.Delay(550);window.Close();window=null;web=null;await Task.Delay(850);
        using(var client=new WebClient()){client.Proxy=null;client.UploadData(new Uri(site,"testing/offline"),new byte[0]);}
        await Show("Disposable");
        await Until("document.querySelector('main') && document.documentElement.dataset.theme==='dark' && document.body.innerText.includes('Offline')","same profile reopens while server is stopped, retaining synthetic session and theme");
        window.Close();window=null;web=null;await Task.Delay(350);
        try{await Show("NoCache");}catch(Exception){if(window==null || !Failed())throw;}
        Check(Failed() && Part<StackPanel>("Options").Visibility==Visibility.Visible,"cold offline start provides retry and regular browser options");
        Log("PASS Windows end-to-end fixture finished");
    }
 }
}
