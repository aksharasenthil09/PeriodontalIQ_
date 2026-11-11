import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        stat: {
          blue: "hsl(var(--stat-blue))",
          "blue-strong": "hsl(var(--stat-blue-strong))",
          amber: "hsl(var(--stat-amber))",
          "amber-strong": "hsl(var(--stat-amber-strong))",
          green: "hsl(var(--stat-green))",
          "green-strong": "hsl(var(--stat-green-strong))",
          violet: "hsl(var(--stat-violet))",
          "violet-strong": "hsl(var(--stat-violet-strong))",
        },
        nav: {
          analysis: {
            bg: "hsl(var(--nav-analysis-bg))",
            tile: "hsl(var(--nav-analysis-tile))",
            accent: "hsl(var(--nav-analysis-accent))",
            icon: "hsl(var(--nav-analysis-icon))",
            heading: "hsl(var(--nav-analysis-heading))",
            body: "hsl(var(--nav-analysis-body))",
            border: "hsl(var(--nav-analysis-border))",
            ring: "hsl(var(--nav-analysis-ring))",
          },
          history: {
            bg: "hsl(var(--nav-history-bg))",
            tile: "hsl(var(--nav-history-tile))",
            accent: "hsl(var(--nav-history-accent))",
            heading: "hsl(var(--nav-history-heading))",
            body: "hsl(var(--nav-history-body))",
            border: "hsl(var(--nav-history-border))",
            ring: "hsl(var(--nav-history-ring))",
          },
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        hero: {
          light: "hsl(var(--hero-light-background))",
          "light-foreground": "hsl(var(--hero-light-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        card: "var(--shadow-card)",
      },
      backgroundImage: {
        "gradient-hero": "var(--gradient-hero)",
        "gradient-hero-light": "var(--gradient-hero-light)",
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [animate],
} satisfies Config;
