const ESC = '\u001b';
const BEL = '\u0007';
const ST = '\u009c';
const MAX_SEQUENCE_LENGTH = 8192;

export class TerminalOutputFilter {
    constructor() {
        this.state = 'text';
        this.sequenceLength = 0;
    }

    write(input) {
        let output = '';

        for (const char of input) {
            const code = char.codePointAt(0);

            if (this.state === 'text') {
                if (char === ESC) this.setState('escape');
                else if (char === '\u009b') this.setState('csi');
                else if (char === '\u009d') this.setState('osc');
                else if (['\u0090', '\u0098', '\u009e', '\u009f'].includes(char)) this.setState('string');
                else if (char === '\n' || char === '\t') output += char;
                else if (code >= 0x20 && !(code >= 0x7f && code <= 0x9f)) output += char;
                continue;
            }

            this.sequenceLength += 1;
            if (this.sequenceLength > MAX_SEQUENCE_LENGTH) {
                this.setState('text');
                continue;
            }

            if (this.state === 'escape') {
                if (char === '[') this.setState('csi');
                else if (char === ']') this.setState('osc');
                else if (['P', 'X', '^', '_'].includes(char)) this.setState('string');
                else if (code >= 0x20 && code <= 0x2f) this.setState('escape-intermediate');
                else this.setState('text');
            } else if (this.state === 'escape-intermediate') {
                if (code < 0x20 || code > 0x2f) this.setState('text');
            } else if (this.state === 'csi') {
                if (char === ESC) this.setState('escape');
                else if (code >= 0x40 && code <= 0x7e) this.setState('text');
                else if (char === '\n') {
                    this.setState('text');
                    output += char;
                }
            } else if (this.state === 'osc') {
                if (char === BEL || char === ST) this.setState('text');
                else if (char === ESC) this.setState('osc-escape');
                else if (char === '\n') {
                    this.setState('text');
                    output += char;
                }
            } else if (this.state === 'osc-escape') {
                if (char === '\\' || char === ST) this.setState('text');
                else if (char !== ESC) this.setState('osc');
            } else if (this.state === 'string') {
                if (char === ST) this.setState('text');
                else if (char === ESC) this.setState('string-escape');
                else if (char === '\n') {
                    this.setState('text');
                    output += char;
                }
            } else if (this.state === 'string-escape') {
                if (char === '\\' || char === ST) this.setState('text');
                else if (char !== ESC) this.setState('string');
            }
        }

        return output;
    }

    setState(state) {
        this.state = state;
        this.sequenceLength = 0;
    }
}
