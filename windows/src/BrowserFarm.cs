using System;
using System.Diagnostics;
using System.IO;
using Microsoft.Win32;

namespace Tiltich {
    internal static class BrowserFarm {
        // Start the normal browser at the public farm root before OAuth begins.
        // Never transfer cookies, a callback URL, the provider request or a verifier.
        internal static ProcessStartInfo Destination(string browser, string system, string legacy, string user) {
            string relative = null;
            if(browser.StartsWith("BraveHTML",StringComparison.OrdinalIgnoreCase))
                relative=@"BraveSoftware\Brave-Browser\Application\brave.exe";
            if(browser.StartsWith("ChromeHTML",StringComparison.OrdinalIgnoreCase))
                relative=@"Google\Chrome\Application\chrome.exe";
            if(browser.StartsWith("MSEdgeHTM",StringComparison.OrdinalIgnoreCase))
                relative=@"Microsoft\Edge\Application\msedge.exe";
            if(relative!=null)foreach(var path in new[]{system,legacy,user}) {
                if(string.IsNullOrWhiteSpace(path) || !Path.IsPathRooted(path))continue;
                string exe=Path.Combine(path,relative);
                if(File.Exists(exe))return new ProcessStartInfo(exe,"--app="+Entry.Address){UseShellExecute=false};
            }
            return new ProcessStartInfo(Entry.Address){UseShellExecute=true};
        }
        internal static ProcessStartInfo Plan(){
            string browser="";
            try {
                browser=Convert.ToString(Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice","ProgId",""));
            }catch{}
            return Destination(browser,Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
        }
        internal static void Open() {
            var start=Plan();
            try {Process.Start(start);}catch(System.ComponentModel.Win32Exception) {
                if(start.UseShellExecute)throw;
                Process.Start(new ProcessStartInfo(Entry.Address){UseShellExecute=true});
            }
        }
    }
}
