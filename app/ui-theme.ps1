# Central UI theme. Keep visual values here; capture and runtime logic must not depend on them.
$UiTheme = @{
    Window = @{
        Width = 900
        Height = 760
        MinimumWidth = 760
        MinimumHeight = 600
        Background = @(242, 245, 248)
        Foreground = @(31, 42, 55)
    }
    Header = @{
        Height = 90
        Background = @(31, 42, 55)
        SecondaryText = @(194, 205, 216)
    }
    Text = @{
        Muted = @(91, 104, 119)
        Error = @(139, 0, 0)
        Success = @(0, 100, 0)
    }
    Surface = @{
        Primary = @(255, 255, 255)
        Log = @(248, 250, 252)
    }
    Action = @{
        Primary = @(34, 112, 181)
        PrimaryText = @(255, 255, 255)
    }
    Layout = @{
        ContentWidth = 832
        Margin = 20
    }
}

function Get-ThemeColor([int[]]$Rgb) {
    return [System.Drawing.Color]::FromArgb($Rgb[0], $Rgb[1], $Rgb[2])
}
