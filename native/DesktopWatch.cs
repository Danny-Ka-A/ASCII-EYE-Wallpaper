using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class DesktopWatch
{
    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    private static extern IntPtr GetShellWindow();

    private static string ClassName(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return "";
        var name = new StringBuilder(256);
        GetClassName(hwnd, name, 256);
        return name.ToString();
    }

    private static bool IsDesktopForeground()
    {
        IntPtr hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return true;
        string cls = ClassName(hwnd);
        if (cls == "Progman" || cls == "WorkerW") return true;
        return hwnd == GetShellWindow();
    }

    private static void Main()
    {
        Console.OutputEncoding = Encoding.ASCII;
        string last = "";
        while (true)
        {
            POINT pt;
            GetCursorPos(out pt);
            int down = (GetAsyncKeyState(0x01) & 0x8000) != 0 ? 1 : 0;
            string mode = IsDesktopForeground() ? "desktop" : "app";
            string line = mode + " " + pt.X + " " + pt.Y + " " + down;
            if (line != last)
            {
                Console.WriteLine(line);
                Console.Out.Flush();
                last = line;
            }
            Thread.Sleep(16);
        }
    }
}
