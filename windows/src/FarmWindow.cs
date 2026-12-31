using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Markup;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Web.WebView2.Core;

namespace Tiltich {
    internal sealed class FarmWindow : Window {
        readonly Grid surface,ui;
        readonly Uri home;
        readonly string root;
        readonly TextBlock host;
        readonly Button back,forward;
        internal WebView2 view;
        bool starting,closed,failed;
        internal bool IsFailed { get { return failed; } }
        internal CoreWebView2 Core {get {return view==null ? null : view.CoreWebView2;}}
        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr handle,int attr,ref int value,int size);
        static Stream Resource(string name) { return typeof(FarmWindow).Assembly.GetManifestResourceStream(name); }
        T Part<T>(string name) where T:FrameworkElement { return (T)ui.FindName(name); }
        void Bind(string name, Action run) { Part<Button>(name).Click+=delegate {Safe(run);}; }
        internal FarmWindow(string directory,Uri address) {
            root=directory;home=address;
            Title="Tiltich Smart Farm";
            Background=Brushes.Black;
            FontFamily=new FontFamily("Segoe UI");
            var area=SystemParameters.WorkArea;
            MinWidth=Math.Min(670,area.Width); MinHeight=Math.Min(470,area.Height);
            Width=Math.Min(1480,area.Width*0.93); Height=Math.Min(960,area.Height*0.94);
            WindowStartupLocation=WindowStartupLocation.CenterScreen;
            if(area.Width<1500 || area.Height<860) WindowState=WindowState.Maximized;
            using(var s=Resource("Workspace.xaml")) ui=(Grid)XamlReader.Load(s);
            Content=ui;
            using(var s=Resource("farm.png")){
                var pic=BitmapFrame.Create(s,BitmapCreateOptions.PreservePixelFormat,BitmapCacheOption.OnLoad);
                Part<Image>("Logo").Source=pic;Icon=pic;
            }
            surface=Part<Grid>("Surface");
            host=Part<TextBlock>("Host");
            back=Part<Button>("Back");forward=Part<Button>("Forward");
            Bind("Back",delegate{if(Core!=null && Core.CanGoBack)Core.GoBack();});
            Bind("Forward",delegate{if(Core!=null && Core.CanGoForward)Core.GoForward();});
            Bind("Reload",delegate{if(failed) Start();else if(Core!=null)Core.Reload();});
            Bind("Home",GoHome);Bind("Browser",BrowserFarm.Open);Bind("Retry",Start);Bind("Fallback",OpenBrowser);
            Bind("More",ShowMenu);
            SourceInitialized+=delegate{try{int on=1;DwmSetWindowAttribute(new WindowInteropHelper(this).Handle,20,ref on,4);}catch{}};
            Loaded+=delegate{Start();};
            Closed+=delegate{closed=true;ReleaseView();};
        }
        internal void Reveal() {
            if(closed)return;
            if(WindowState==WindowState.Minimized)WindowState=WindowState.Normal;
            Activate();if(view!=null)view.Focus();
        }
        void Safe(Action action) {
            if(closed)return;
            try {action();}catch{Inform("This action is currently unavailable. Try reopening the farm or using your browser.");}
        }
        void Inform(string message) { MessageBox.Show(this,message,"Tiltich Smart Farm",MessageBoxButton.OK,MessageBoxImage.Information); }
        void GoHome() {
            if(failed || Core==null)Start();
            else Core.Navigate(home.AbsoluteUri);
        }
        void OpenBrowser() {
            // Never relay a callback URL, a query, or session data to another browser.
            Process.Start(new ProcessStartInfo(home.AbsoluteUri){UseShellExecute=true});
        }
        void Add(ContextMenu menu,string text,Action onClick,bool enabled) {
            var item=new MenuItem {Header=text,IsEnabled=enabled,Padding=new Thickness(9,6,17,6)};
            item.Click+=delegate{Safe(onClick);};menu.Items.Add(item);
        }
        void ShowMenu() {
            bool ready=Core!=null && !failed;
            var menu=new ContextMenu{PlacementTarget=Part<Button>("More"),Placement=System.Windows.Controls.Primitives.PlacementMode.Bottom,FontFamily=FontFamily,FontSize=14};
            Add(menu,"Zoom in",()=>Zoom(1),ready);
            Add(menu,"Zoom out",()=>Zoom(-1),ready);
            Add(menu,ready?"Reset zoom  (" + Math.Round(view.ZoomFactor*100) + "%)":"Reset zoom",()=>Zoom(0),ready);
            menu.Items.Add(new Separator());
            Add(menu,"Print page…",()=>Core.ShowPrintUI(),ready);
            Add(menu,"Downloads",()=>Core.OpenDefaultDownloadDialog(),ready);
            menu.Items.Add(new Separator());
            Add(menu,"Open in default browser",OpenBrowser,true);
            Add(menu,"Create desktop shortcut",()=>CreateShortcut(false),true);
            Add(menu,"Create Google sign-in shortcut",()=>CreateShortcut(true),true);
            Add(menu,"Sign-in help",()=>Inform("Workers can use their existing worker number and PIN here.\n\nFor owner access choose Google sign-in, then Continue with Google in the browser window. Complete sign-in and keep working there. New accounts need primary owner approval.\n\nThe two profiles keep their own sessions and pending changes. Let entries finish syncing before switching."),true);
            Add(menu,"About Tiltich",()=>Inform("Tiltich Smart Farm\nWindows desktop 30.0  ·  x64\n\n"+home.Host+"\n\nThis window loads your shared farm. Changes sync to the same records as your other devices. Open the farm online first. Keep your app data until all entries have synced."),true);
            menu.IsOpen=true;
        }
        internal void Zoom(int steps) {
            view.ZoomFactor=steps==0 ? 1.0 : Math.Max(0.6,Math.Min(2.0,Math.Round(view.ZoomFactor+steps*0.1,2)));
        }
        static void Property(object instance,string name,string value) {
            instance.GetType().InvokeMember(name,BindingFlags.SetProperty,null,instance,new object[]{value});
        }
        internal static bool WriteShortcut(string destination,string exe,bool google) {
            if(File.Exists(destination))return false;
            object shell=null,link=null;
            try {
                shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
                link=shell.GetType().InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,shell,new object[]{destination});
                Property(link,"TargetPath",exe);if(google)Property(link,"Arguments","--google");Property(link,"WorkingDirectory",Path.GetDirectoryName(exe));
                Property(link,"Description","Open Tiltich Smart Farm");Property(link,"IconLocation",exe+",0");
                link.GetType().InvokeMember("Save",BindingFlags.InvokeMethod,null,link,null);
                if(!File.Exists(destination))throw new IOException();
                return true;
            } finally {
                if(link!=null)Marshal.FinalReleaseComObject(link);
                if(shell!=null)Marshal.FinalReleaseComObject(shell);
            }
        }
        void CreateShortcut(bool google) {
            string dir=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            if(String.IsNullOrEmpty(dir))throw new IOException();
            bool created=WriteShortcut(Path.Combine(dir,google?"Tiltich Smart Farm (Google).lnk":"Tiltich Smart Farm.lnk"),Assembly.GetEntryAssembly().Location,google);
            Inform(created ? "Desktop shortcut created. Leave the executable in this folder so the shortcut keeps working." : "A Tiltich Smart Farm shortcut already exists. It was left unchanged.");
        }
        void ReleaseView() {
            if(view==null)return;
            var old=view;view=null;surface.Children.Clear();
            try{old.Dispose();}catch{}
        }
        void SetStatus(bool error,string title,string hint) {
            if(closed)return;
            failed=error;
            Part<StackPanel>("Status").Visibility=Visibility.Visible;
            Part<TextBlock>("Heading").Text=title;Part<TextBlock>("Hint").Text=hint;
            Part<ProgressBar>("Wait").Visibility=error?Visibility.Collapsed:Visibility.Visible;
            Part<StackPanel>("Options").Visibility=error?Visibility.Visible:Visibility.Collapsed;
            if(view!=null)view.Visibility=Visibility.Hidden;
            back.IsEnabled=false;forward.IsEnabled=false;
            host.Text=home.Host;
        }
        void Problem(string text) {
            SetStatus(true,"Unable to open the farm",text);
        }
        async void Start() {
            if(starting || closed)return;
            starting=true;
            try {
                ReleaseView();
                SetStatus(false,"Tiltich Smart Farm","Opening your farm…");
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(root,"Profile"),null);
                if(closed)return;
                var browser=new WebView2{DefaultBackgroundColor=System.Drawing.Color.Black,Visibility=Visibility.Hidden};
                view=browser;
                surface.Children.Add(browser);
                await browser.EnsureCoreWebView2Async(env);
                if(closed || browser!=view)return;
                browser.AllowExternalDrop=false;
                Attach(browser.CoreWebView2);
                browser.CoreWebView2.Navigate(home.AbsoluteUri);
            } catch(WebView2RuntimeNotFoundException) {
                Problem("Microsoft Edge WebView2 Runtime is missing. You can open Tiltich in your usual browser.");
            } catch(Exception) {
                Problem("Check that Microsoft Edge WebView2 is available and your Windows profile is writable. You can also use your browser.");
            } finally {starting=false;}
        }
        internal static bool SameFarm(Uri uri,Uri origin) {
            return uri!=null && uri.IsAbsoluteUri && uri.UserInfo=="" && uri.Scheme==origin.Scheme &&
                uri.IdnHost==origin.IdnHost && uri.Port==origin.Port;
        }
        internal static bool TrustedPage(Uri uri,Uri origin) {
            if(SameFarm(uri,origin))return true;
            if(uri==null || !uri.IsAbsoluteUri || uri.UserInfo!="" || uri.Scheme!="https" || !uri.IsDefaultPort)return false;
            string h=uri.IdnHost.ToLowerInvariant();
            return h=="chatgpt.com" || h.EndsWith(".chatgpt.com",StringComparison.Ordinal) ||
                h=="openai.com" || h.EndsWith(".openai.com",StringComparison.Ordinal) ||
                h=="auth0.openai.com";
        }
        internal static bool BrowserLogin(Uri uri) {
            if(uri==null || !uri.IsAbsoluteUri || uri.Scheme!="https" || !uri.IsDefaultPort || uri.UserInfo!="")return false;
            return uri.IdnHost=="accounts.google.com" || (uri.IdnHost=="bwtlgsdlayafxletkvja.supabase.co" && uri.AbsolutePath=="/auth/v1/authorize");
        }
        void External(Uri uri) {
            if(uri.Scheme!="https" || !uri.IsDefaultPort || uri.UserInfo!="")return;
            Dispatcher.BeginInvoke(new Action(delegate {
                if(closed)return;
                if(MessageBox.Show(this,"Open a link to "+uri.IdnHost+" in your default browser?","Leave Tiltich",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No)==MessageBoxResult.Yes)
                    Safe(()=>Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true}));
            }));
        }
        void History(CoreWebView2 web) {
            if(closed || failed || Core!=web)return;
            back.IsEnabled=web.CanGoBack;forward.IsEnabled=web.CanGoForward;
            Uri current;
            if(Uri.TryCreate(web.Source,UriKind.Absolute,out current) && TrustedPage(current,home))
                host.Text=current.IdnHost;
        }
        void Attach(CoreWebView2 web) {
            web.Settings.AreHostObjectsAllowed=false;
            web.Settings.IsWebMessageEnabled=false;
            web.Settings.IsPasswordAutosaveEnabled=false;
            web.Settings.IsGeneralAutofillEnabled=false;
            web.Settings.IsBuiltInErrorPageEnabled=false;
            web.LaunchingExternalUriScheme+=delegate(object sender,CoreWebView2LaunchingExternalUriSchemeEventArgs e){e.Cancel=true;};
            web.NavigationStarting+=delegate(object sender, CoreWebView2NavigationStartingEventArgs e) {
                Uri target;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out target)){e.Cancel=true;return;}
                if(BrowserLogin(target)) {
                    e.Cancel=true;
                    Dispatcher.BeginInvoke(new Action(delegate{Safe(BrowserFarm.Open);}));
                    return;
                }
                if(!TrustedPage(target,home)){
                    e.Cancel=true;
                    if(e.IsUserInitiated && !e.IsRedirected)External(target);
                    else Dispatcher.BeginInvoke(new Action(delegate{
                        if(!closed)Inform("This sign-in step requires a regular browser. Choose Open in browser and sign in there.");
                    }));
                }
            };
            web.NewWindowRequested+=delegate(object sender,CoreWebView2NewWindowRequestedEventArgs e) {
                e.Handled=true;
                Uri uri;
                if(!e.IsUserInitiated || !Uri.TryCreate(e.Uri,UriKind.Absolute,out uri))return;
                if(BrowserLogin(uri)) {Dispatcher.BeginInvoke(new Action(delegate{Safe(BrowserFarm.Open);}));return;}
                if(TrustedPage(uri,home))
                    Dispatcher.BeginInvoke(new Action(delegate{if(!closed && Core==web)Safe(()=>web.Navigate(uri.AbsoluteUri));}));
                else External(uri);
            };
            web.SourceChanged+=delegate{History(web);};
            web.HistoryChanged+=delegate{History(web);};
            web.NavigationCompleted+=delegate(object sender,CoreWebView2NavigationCompletedEventArgs e) {
                if(closed || Core!=web)return;
                if(!e.IsSuccess){
                    if(e.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled)return;
                    Problem("Check your connection and try again. Open Tiltich online once on this PC to prepare offline access. Your local app data has been kept.");
                    return;
                }
                if(e.HttpStatusCode>=400){
                    Problem("The farm returned HTTP "+e.HttpStatusCode+". Try again in a moment or open the farm in your browser.");
                    return;
                }
                failed=false;
                Part<StackPanel>("Status").Visibility=Visibility.Collapsed;
                view.Visibility=Visibility.Visible;
                History(web);view.Focus();
            };
            web.ProcessFailed+=delegate(object sender,CoreWebView2ProcessFailedEventArgs e){
                if(!closed && (e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited))
                    Dispatcher.BeginInvoke(new Action(delegate{if(!closed && view!=null)Problem("The desktop browser stopped. Reopen your farm to continue with the same profile.");}));
            };
        }
    }
}
