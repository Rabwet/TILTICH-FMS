using System;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.IO;
using System.Security.Cryptography;
using System.Threading;
using System.Windows;
using System.Windows.Threading;

[assembly:AssemblyTitle("Tiltich Smart Farm Desktop")]
[assembly:AssemblyDescription("Windows desktop client for Tiltich Smart Farm")]
[assembly:AssemblyCompany("Tiltich")]
[assembly:AssemblyProduct("Tiltich Smart Farm")]
[assembly:AssemblyVersion("30.0.0.0")]
[assembly:AssemblyFileVersion("30.0.0.0")]
[assembly:AssemblyInformationalVersion("30.0.0")]

namespace Tiltich {
    internal static class Entry {
        internal const string Address="https://tiltich-smart-farm.nosh-6705.chatgpt.site/";
        [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
        static extern int SetCurrentProcessExplicitAppUserModelID(string id);
        [STAThread]
        static int Main(string[] args) {
            try {
                SetCurrentProcessExplicitAppUserModelID("Tiltich.SmartFarm.Desktop");
                if(args.Length==1 && args[0]=="--google") {BrowserFarm.Open(); return 0;}
                bool first;
                using(var running = new Mutex(true,@"Local\Tiltich.SmartFarm.Desktop.Run",out first))
                using(var restore = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Tiltich.SmartFarm.Desktop.Show")) {
                    if(!first){ restore.Set(); return 0; }
                    var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Tiltich","Desktop");
                    try {
                        Runtime.Prepare(root);
                        return Launch(root,restore);
                    } finally {running.ReleaseMutex();}
                }
            } catch(Exception) {
                if(MessageBox.Show("Tiltich couldn't start its desktop window. Check that Microsoft Edge WebView2 is installed and your Windows profile is writable.\n\nOpen the shared farm in your default browser?","Tiltich Smart Farm",MessageBoxButton.YesNo,MessageBoxImage.Warning)==MessageBoxResult.Yes) {
                    try{System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(Address){UseShellExecute=true});}catch{}
                }
                return 1;
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        static int Launch(string root,EventWaitHandle restore) {
            var application=new Application();
            var window=new FarmWindow(root,new Uri(Address));
            var signal=ThreadPool.RegisterWaitForSingleObject(restore, (s,timeout)=>{
                window.Dispatcher.BeginInvoke(new Action(window.Reveal));
            },null,Timeout.Infinite,false);
            try {return application.Run(window);} finally {signal.Unregister(null);}
        }
    }

    internal static class Runtime {
        static byte[] Resource(string name) {
            using(var s=typeof(Runtime).Assembly.GetManifestResourceStream(name))
            using(var buf=new MemoryStream()){
                if(s==null)throw new InvalidDataException("Missing resource");
                s.CopyTo(buf);return buf.ToArray();
            }
        }
        static string Digest(byte[] data) {
            using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(data)).Replace("-","");
        }
        // Extract just the signed x64 native loader. Managed assemblies are loaded from the executable.
        internal static void Prepare(string root) {
            var core=Assembly.Load(Resource("Microsoft.Web.WebView2.Core.dll"));
            var wpf=Assembly.Load(Resource("Microsoft.Web.WebView2.Wpf.dll"));
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object source,ResolveEventArgs e) {
                if(e.Name==core.FullName)return core;
                if(e.Name==wpf.FullName)return wpf;
                return null;
            };
            var bytes=Resource("WebView2Loader.dll");
            var hash=Digest(bytes);
            string dir=Path.Combine(root,"Runtime",hash.Substring(0,20));
            Directory.CreateDirectory(dir);
            string target=Path.Combine(dir,"WebView2Loader.dll");
            if(!File.Exists(target)){
                string temp=Path.Combine(dir,Guid.NewGuid().ToString("N")+".tmp");
                try {
                    using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None))
                        output.Write(bytes,0,bytes.Length);
                    File.Move(temp,target);
                } finally {if(File.Exists(temp))File.Delete(temp);}
            }
            if(Digest(File.ReadAllBytes(target))!=hash)throw new InvalidDataException("Unexpected WebView2 loader");
            Configure(dir);
        }
        [MethodImpl(MethodImplOptions.NoInlining)]
        static void Configure(string path) {
            Microsoft.Web.WebView2.Core.CoreWebView2Environment.SetLoaderDllFolderPath(path);
        }
    }
}
