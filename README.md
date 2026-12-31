# CueDeck

![GitHub stars](https://img.shields.io/github/stars/RedKaiser505/CueDeck?style=flat-square)
![GitHub license](https://img.shields.io/github/license/RedKaiser505/CueDeck?style=flat-square)
![GitHub last commit](https://img.shields.io/github/last-commit/RedKaiser505/CueDeck?style=flat-square)

CueDeck is a specialized developer tool built with TypeScript and React to help solve and manage common YouTube Music playback and queue problems.

## Screenshot

![CueDeck full-page screenshot](screenshot.png)

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [Contributing](#contributing)
- [License](#license)

## Features

- **Queue Management**: Efficiently handle and organize your music playback queue.
- **AI Integration**: Powered by `@google/genai` for enhanced recommendations and processing.
- **Modern UI**: Styled with Tailwind CSS and equipped with Lucide icons.
- **Fast Performance**: Built on Vite and React 19 for rapid loading and responsiveness.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS, Lucide React
- **Backend/Server**: Express, Dotenv
- **Build Tool**: Vite
- **AI**: Google GenAI SDK

## Quick Start

### Prerequisites

Make sure you have Node.js installed on your system.

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/RedKaiser505/CueDeck.git
   cd CueDeck
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure your environment variables:
   ```bash
   cp .env.example .env
   ```

4. Start the development server:
   ```bash
   npm run dev
   ```

## Usage

Run the production build or preview using the provided npm scripts:

```bash
# Build for production
npm run build

# Preview production build locally
npm run preview

# Run type checking
npm run lint
```

## Contributing

Contributions are welcome! Please feel free to open issues or submit pull requests for any improvements.

## License

This project is open source and available under the [MIT License](./LICENSE).