import { MathText } from './MathText';

export interface LessonDiagramProps {
  diagramId: string;
  caption: string;
  altText: string;
}

function DiagramSvg({ diagramId, altText }: { diagramId: string; altText: string }) {
  const stroke = 'var(--q-sea-green)';
  const accent = 'var(--q-coral)';
  const cream = 'var(--q-cream)';
  const muted = 'var(--q-muted)';
  const rule = 'var(--q-rule-strong)';
  const boxFill = 'var(--q-ink-soft)';

  switch (diagramId) {
    case 'classical-vs-quantum-bit':
      return (
        <svg viewBox="0 0 660 190" role="img" aria-label={altText} className="h-auto w-full">
          {/* Classical Bit */}
          <rect
            x="16"
            y="24"
            width="184"
            height="142"
            rx="6"
            fill={boxFill}
            stroke={rule}
            strokeWidth="1"
          />
          <text
            x="108"
            y="48"
            textAnchor="middle"
            fill={muted}
            fontSize="11"
            fontFamily="monospace"
          >
            CLASSICAL BIT
          </text>
          <circle cx="72" cy="100" r="20" fill="none" stroke={cream} strokeWidth="1.8" />
          <text
            x="72"
            y="105"
            textAnchor="middle"
            fill={cream}
            fontSize="14"
            fontFamily="monospace"
          >
            0
          </text>
          <text
            x="108"
            y="104"
            textAnchor="middle"
            fill={muted}
            fontSize="11"
            fontFamily="sans-serif"
          >
            or
          </text>
          <circle
            cx="144"
            cy="100"
            r="20"
            fill="none"
            stroke={muted}
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
          <text
            x="144"
            y="105"
            textAnchor="middle"
            fill={muted}
            fontSize="14"
            fontFamily="monospace"
          >
            1
          </text>
          <text
            x="108"
            y="146"
            textAnchor="middle"
            fill={muted}
            fontSize="10"
            fontFamily="monospace"
          >
            Definite value
          </text>

          {/* Probabilistic Bit */}
          <rect
            x="238"
            y="24"
            width="184"
            height="142"
            rx="6"
            fill={boxFill}
            stroke={rule}
            strokeWidth="1"
          />
          <text
            x="330"
            y="48"
            textAnchor="middle"
            fill={muted}
            fontSize="11"
            fontFamily="monospace"
          >
            PROBABILISTIC BIT
          </text>
          <rect x="274" y="114" width="112" height="12" rx="2" fill="rgba(213,236,225,0.12)" />
          <rect x="274" y="114" width="67" height="12" rx="2" fill={stroke} />
          <text x="274" y="96" fill={cream} fontSize="12" fontFamily="monospace">
            p₀ = 0.6
          </text>
          <text x="386" y="96" textAnchor="end" fill={muted} fontSize="12" fontFamily="monospace">
            p₁ = 0.4
          </text>
          <text
            x="330"
            y="146"
            textAnchor="middle"
            fill={muted}
            fontSize="10"
            fontFamily="monospace"
          >
            p₀, p₁ ≥ 0, sum = 1
          </text>

          {/* Qubit */}
          <rect
            x="460"
            y="24"
            width="184"
            height="142"
            rx="6"
            fill={boxFill}
            stroke={accent}
            strokeWidth="1.2"
          />
          <text
            x="552"
            y="48"
            textAnchor="middle"
            fill={accent}
            fontSize="11"
            fontFamily="monospace"
          >
            QUBIT
          </text>
          <circle cx="552" cy="96" r="32" fill="none" stroke={stroke} strokeWidth="1.3" />
          <ellipse
            cx="552"
            cy="96"
            rx="32"
            ry="10"
            fill="none"
            stroke={rule}
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <line x1="552" y1="96" x2="574" y2="74" stroke={accent} strokeWidth="2.2" />
          <circle cx="574" cy="74" r="3.5" fill={cream} />
          <text
            x="552"
            y="146"
            textAnchor="middle"
            fill={cream}
            fontSize="10"
            fontFamily="monospace"
          >
            |α|² + |β|² = 1 (α, β ∈ ℂ)
          </text>
        </svg>
      );

    case 'bloch-sphere-axes':
      return (
        <svg viewBox="0 0 520 260" role="img" aria-label={altText} className="h-auto w-full">
          <circle cx="260" cy="130" r="88" fill="none" stroke={stroke} strokeWidth="1.5" />
          <ellipse
            cx="260"
            cy="130"
            rx="88"
            ry="28"
            fill="none"
            stroke={rule}
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
          {/* Z axis */}
          <line x1="260" y1="24" x2="260" y2="236" stroke={cream} strokeWidth="1.4" />
          <circle cx="260" cy="42" r="4" fill={accent} />
          <circle cx="260" cy="218" r="4" fill={stroke} />
          <text x="272" y="34" fill={cream} fontSize="13" fontFamily="monospace">
            |0⟩ (+Z)
          </text>
          <text x="272" y="230" fill={muted} fontSize="13" fontFamily="monospace">
            |1⟩ (−Z)
          </text>
          {/* X axis */}
          <line x1="176" y1="158" x2="344" y2="102" stroke={accent} strokeWidth="1.3" />
          <text x="352" y="102" fill={accent} fontSize="12" fontFamily="monospace">
            |+⟩ (+X)
          </text>
          <text x="114" y="166" fill={muted} fontSize="12" fontFamily="monospace">
            |−⟩ (−X)
          </text>
          {/* Y axis */}
          <line
            x1="172"
            y1="130"
            x2="348"
            y2="130"
            stroke={stroke}
            strokeWidth="1.1"
            strokeDasharray="3 3"
          />
          <text x="356" y="135" fill={stroke} fontSize="12" fontFamily="monospace">
            |+i⟩ (+Y)
          </text>
          <text x="108" y="135" fill={muted} fontSize="12" fontFamily="monospace">
            |−i⟩ (−Y)
          </text>
          {/* Example vector */}
          <line x1="260" y1="130" x2="314" y2="82" stroke={cream} strokeWidth="2.2" />
          <circle cx="314" cy="82" r="4" fill={cream} />
          <text x="322" y="78" fill={cream} fontSize="12" fontFamily="monospace">
            |ψ(θ, φ)⟩
          </text>
        </svg>
      );

    case 'superposition-interference':
      return (
        <svg viewBox="0 0 640 190" role="img" aria-label={altText} className="h-auto w-full">
          {/* Constructive path */}
          <rect
            x="20"
            y="20"
            width="284"
            height="150"
            rx="6"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1"
          />
          <text
            x="162"
            y="44"
            textAnchor="middle"
            fill={stroke}
            fontSize="11"
            fontFamily="monospace"
          >
            φ = 0 → |+⟩ = (|0⟩ + |1⟩)/√2
          </text>
          <text x="48" y="84" fill={muted} fontSize="11" fontFamily="monospace">
            Z-basis:
          </text>
          <rect x="118" y="72" width="70" height="14" rx="2" fill={stroke} />
          <text x="196" y="84" fill={cream} fontSize="11" fontFamily="monospace">
            50% |0⟩ / 50% |1⟩
          </text>
          <text x="48" y="128" fill={muted} fontSize="11" fontFamily="monospace">
            After H:
          </text>
          <rect x="118" y="116" width="140" height="14" rx="2" fill={accent} />
          <text x="118" y="148" fill={cream} fontSize="11" fontFamily="monospace">
            100% |0⟩ (constructive)
          </text>

          {/* Destructive path */}
          <rect
            x="336"
            y="20"
            width="284"
            height="150"
            rx="6"
            fill={boxFill}
            stroke={accent}
            strokeWidth="1"
          />
          <text
            x="478"
            y="44"
            textAnchor="middle"
            fill={accent}
            fontSize="11"
            fontFamily="monospace"
          >
            φ = π → |−⟩ = (|0⟩ − |1⟩)/√2
          </text>
          <text x="364" y="84" fill={muted} fontSize="11" fontFamily="monospace">
            Z-basis:
          </text>
          <rect x="434" y="72" width="70" height="14" rx="2" fill={stroke} />
          <text x="512" y="84" fill={cream} fontSize="11" fontFamily="monospace">
            50% |0⟩ / 50% |1⟩
          </text>
          <text x="364" y="128" fill={muted} fontSize="11" fontFamily="monospace">
            After H:
          </text>
          <rect x="434" y="116" width="140" height="14" rx="2" fill={cream} />
          <text x="434" y="148" fill={cream} fontSize="11" fontFamily="monospace">
            100% |1⟩ (|0⟩ cancels!)
          </text>
        </svg>
      );

    case 'single-qubit-gates-circuit':
      return (
        <svg viewBox="0 0 600 130" role="img" aria-label={altText} className="h-auto w-full">
          <line x1="60" y1="60" x2="520" y2="60" stroke={rule} strokeWidth="2" />
          <text x="26" y="65" fill={cream} fontSize="14" fontFamily="monospace">
            |0⟩
          </text>
          {[
            { x: 130, label: 'H', color: stroke, sub: '|+⟩' },
            { x: 270, label: 'Z', color: accent, sub: '|−⟩' },
            { x: 410, label: 'H', color: stroke, sub: '|1⟩' },
          ].map((g) => (
            <g key={`${g.x}-${g.label}`}>
              <rect
                x={g.x}
                y="36"
                width="48"
                height="48"
                rx="4"
                fill={boxFill}
                stroke={g.color}
                strokeWidth="1.6"
              />
              <text
                x={g.x + 24}
                y="66"
                textAnchor="middle"
                fill={cream}
                fontSize="18"
                fontFamily="monospace"
              >
                {g.label}
              </text>
              <text
                x={g.x + 76}
                y="106"
                textAnchor="middle"
                fill={muted}
                fontSize="12"
                fontFamily="monospace"
              >
                {g.sub}
              </text>
            </g>
          ))}
          <text x="536" y="65" fill={accent} fontSize="14" fontFamily="monospace">
            |1⟩
          </text>
        </svg>
      );

    case 'bell-state-circuit':
      return (
        <svg viewBox="0 0 560 170" role="img" aria-label={altText} className="h-auto w-full">
          <line x1="80" y1="54" x2="430" y2="54" stroke={rule} strokeWidth="2" />
          <line x1="80" y1="118" x2="430" y2="118" stroke={rule} strokeWidth="2" />
          <text x="24" y="59" fill={cream} fontSize="13" fontFamily="monospace">
            q₀: |0⟩
          </text>
          <text x="24" y="123" fill={cream} fontSize="13" fontFamily="monospace">
            q₁: |0⟩
          </text>
          {/* H gate */}
          <rect
            x="145"
            y="30"
            width="48"
            height="48"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.6"
          />
          <text
            x="169"
            y="60"
            textAnchor="middle"
            fill={cream}
            fontSize="18"
            fontFamily="monospace"
          >
            H
          </text>
          {/* CNOT */}
          <line x1="295" y1="54" x2="295" y2="118" stroke={accent} strokeWidth="2" />
          <circle cx="295" cy="54" r="7" fill={accent} />
          <circle cx="295" cy="118" r="16" fill={boxFill} stroke={accent} strokeWidth="2" />
          <line x1="283" y1="118" x2="307" y2="118" stroke={accent} strokeWidth="2" />
          <line x1="295" y1="106" x2="295" y2="130" stroke={accent} strokeWidth="2" />
          {/* Output brace */}
          <text x="444" y="84" fill={cream} fontSize="13" fontFamily="monospace">
            |Φ⁺⟩ =
          </text>
          <text x="444" y="102" fill={stroke} fontSize="12" fontFamily="monospace">
            (|00⟩+|11⟩)/√2
          </text>
        </svg>
      );

    case 'deutsch-jozsa-circuit':
      return (
        <svg viewBox="0 0 640 190" role="img" aria-label={altText} className="h-auto w-full">
          <line x1="90" y1="56" x2="555" y2="56" stroke={rule} strokeWidth="2.5" />
          <line x1="90" y1="130" x2="555" y2="130" stroke={rule} strokeWidth="2" />
          <text x="18" y="61" fill={cream} fontSize="12" fontFamily="monospace">
            |0⟩⊗n
          </text>
          <text x="18" y="135" fill={cream} fontSize="12" fontFamily="monospace">
            |0⟩ anc
          </text>
          {/* Input H^n */}
          <rect
            x="130"
            y="34"
            width="52"
            height="44"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <text
            x="156"
            y="61"
            textAnchor="middle"
            fill={cream}
            fontSize="14"
            fontFamily="monospace"
          >
            H⊗n
          </text>
          {/* Ancilla X, H */}
          <rect
            x="112"
            y="108"
            width="40"
            height="44"
            rx="4"
            fill={boxFill}
            stroke={muted}
            strokeWidth="1.4"
          />
          <text
            x="132"
            y="135"
            textAnchor="middle"
            fill={cream}
            fontSize="15"
            fontFamily="monospace"
          >
            X
          </text>
          <rect
            x="166"
            y="108"
            width="40"
            height="44"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.4"
          />
          <text
            x="186"
            y="135"
            textAnchor="middle"
            fill={cream}
            fontSize="15"
            fontFamily="monospace"
          >
            H
          </text>
          {/* Oracle */}
          <rect
            x="258"
            y="30"
            width="96"
            height="128"
            rx="6"
            fill={boxFill}
            stroke={accent}
            strokeWidth="1.8"
          />
          <text
            x="306"
            y="96"
            textAnchor="middle"
            fill={accent}
            fontSize="16"
            fontFamily="monospace"
          >
            Uf
          </text>
          <text
            x="306"
            y="114"
            textAnchor="middle"
            fill={muted}
            fontSize="10"
            fontFamily="monospace"
          >
            phase kickback
          </text>
          {/* Final H^n */}
          <rect
            x="406"
            y="34"
            width="52"
            height="44"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <text
            x="432"
            y="61"
            textAnchor="middle"
            fill={cream}
            fontSize="14"
            fontFamily="monospace"
          >
            H⊗n
          </text>
          {/* Measure */}
          <rect
            x="494"
            y="34"
            width="48"
            height="44"
            rx="4"
            fill={boxFill}
            stroke={cream}
            strokeWidth="1.4"
          />
          <path d="M506 66 A14 14 0 0 1 530 66" fill="none" stroke={cream} strokeWidth="1.4" />
          <line x1="518" y1="66" x2="528" y2="48" stroke={accent} strokeWidth="1.5" />
          <text x="562" y="52" fill={stroke} fontSize="11" fontFamily="monospace">
            0…0 → const
          </text>
          <text x="562" y="68" fill={accent} fontSize="11" fontFamily="monospace">
            else → bal.
          </text>
        </svg>
      );

    case 'teleportation-protocol':
      return (
        <svg viewBox="0 0 650 200" role="img" aria-label={altText} className="h-auto w-full">
          {[50, 105, 160].map((y, i) => (
            <line
              key={y}
              x1="78"
              y1={y}
              x2="555"
              y2={y}
              stroke={i === 2 ? stroke : rule}
              strokeWidth="1.8"
            />
          ))}
          <text x="16" y="55" fill={accent} fontSize="12" fontFamily="monospace">
            A₁: |ψ⟩
          </text>
          <text x="16" y="110" fill={cream} fontSize="12" fontFamily="monospace">
            A₂: ┐
          </text>
          <text x="16" y="165" fill={stroke} fontSize="12" fontFamily="monospace">
            B : ┘Φ⁺
          </text>
          {/* CNOT A1->A2 */}
          <line x1="150" y1="50" x2="150" y2="105" stroke={accent} strokeWidth="1.8" />
          <circle cx="150" cy="50" r="6" fill={accent} />
          <circle cx="150" cy="105" r="13" fill={boxFill} stroke={accent} strokeWidth="1.8" />
          <line x1="141" y1="105" x2="159" y2="105" stroke={accent} strokeWidth="1.8" />
          <line x1="150" y1="96" x2="150" y2="114" stroke={accent} strokeWidth="1.8" />
          {/* H on A1 */}
          <rect
            x="200"
            y="30"
            width="40"
            height="40"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <text
            x="220"
            y="56"
            textAnchor="middle"
            fill={cream}
            fontSize="16"
            fontFamily="monospace"
          >
            H
          </text>
          {/* Measurements */}
          {[30, 85].map((y) => (
            <g key={y}>
              <rect
                x="275"
                y={y}
                width="42"
                height="40"
                rx="4"
                fill={boxFill}
                stroke={cream}
                strokeWidth="1.3"
              />
              <path
                d={`M285 ${y + 29} A11 11 0 0 1 307 ${y + 29}`}
                fill="none"
                stroke={cream}
                strokeWidth="1.2"
              />
              <line x1="296" y1={y + 29} x2="305" y2={y + 13} stroke={accent} strokeWidth="1.4" />
            </g>
          ))}
          {/* Classical control wires */}
          <line
            x1="317"
            y1="105"
            x2="404"
            y2="105"
            stroke={muted}
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          <line
            x1="404"
            y1="105"
            x2="404"
            y2="140"
            stroke={muted}
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          <line
            x1="317"
            y1="50"
            x2="478"
            y2="50"
            stroke={muted}
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          <line
            x1="478"
            y1="50"
            x2="478"
            y2="140"
            stroke={muted}
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          {/* Corrections on Bob */}
          <rect
            x="382"
            y="140"
            width="44"
            height="40"
            rx="4"
            fill={boxFill}
            stroke={accent}
            strokeWidth="1.6"
          />
          <text
            x="404"
            y="165"
            textAnchor="middle"
            fill={cream}
            fontSize="13"
            fontFamily="monospace"
          >
            Xᵐ²
          </text>
          <rect
            x="456"
            y="140"
            width="44"
            height="40"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.6"
          />
          <text
            x="478"
            y="165"
            textAnchor="middle"
            fill={cream}
            fontSize="13"
            fontFamily="monospace"
          >
            Zᵐ¹
          </text>
          <text x="565" y="165" fill={accent} fontSize="13" fontFamily="monospace">
            |ψ⟩
          </text>
        </svg>
      );

    case 'grover-amplification':
      return (
        <svg viewBox="0 0 640 185" role="img" aria-label={altText} className="h-auto w-full">
          {[
            { x: 20, title: '1. UNIFORM |s⟩', bars: [42, 42, 42, 42], meanY: 96, highlight: -1 },
            {
              x: 226,
              title: '2. PHASE ORACLE O',
              bars: [42, 42, 42, -42],
              meanY: 117,
              highlight: 3,
            },
            { x: 432, title: '3. DIFFUSION D', bars: [6, 6, 6, 78], meanY: 117, highlight: 3 },
          ].map((stage) => (
            <g key={stage.title}>
              <rect
                x={stage.x}
                y="16"
                width="188"
                height="156"
                rx="6"
                fill={boxFill}
                stroke={rule}
                strokeWidth="1"
              />
              <text
                x={stage.x + 94}
                y="36"
                textAnchor="middle"
                fill={muted}
                fontSize="10.5"
                fontFamily="monospace"
              >
                {stage.title}
              </text>
              <line
                x1={stage.x + 20}
                y1="128"
                x2={stage.x + 168}
                y2="128"
                stroke={rule}
                strokeWidth="1"
              />
              <line
                x1={stage.x + 20}
                y1={stage.meanY}
                x2={stage.x + 168}
                y2={stage.meanY}
                stroke={accent}
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              {stage.bars.map((h, i) => {
                const bx = stage.x + 28 + i * 35;
                const by = h >= 0 ? 128 - h : 128;
                return (
                  <rect
                    key={i}
                    x={bx}
                    y={by}
                    width="22"
                    height={Math.abs(h)}
                    rx="2"
                    fill={i === stage.highlight ? accent : stroke}
                  />
                );
              })}
              <text
                x={stage.x + 144}
                y="158"
                textAnchor="middle"
                fill={accent}
                fontSize="10"
                fontFamily="monospace"
              >
                |w⟩
              </text>
            </g>
          ))}
        </svg>
      );

    case 'qft-circuit-overview':
      return (
        <svg viewBox="0 0 640 185" role="img" aria-label={altText} className="h-auto w-full">
          {[46, 96, 146].map((y, i) => (
            <g key={y}>
              <line x1="68" y1={y} x2="575" y2={y} stroke={rule} strokeWidth="1.8" />
              <text x="20" y={y + 5} fill={cream} fontSize="12" fontFamily="monospace">
                q{i}
              </text>
            </g>
          ))}
          <rect
            x="96"
            y="28"
            width="38"
            height="36"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.4"
          />
          <text
            x="115"
            y="51"
            textAnchor="middle"
            fill={cream}
            fontSize="14"
            fontFamily="monospace"
          >
            H
          </text>
          <line x1="174" y1="46" x2="174" y2="96" stroke={accent} strokeWidth="1.5" />
          <circle cx="174" cy="96" r="5" fill={accent} />
          <rect
            x="155"
            y="28"
            width="38"
            height="36"
            rx="4"
            fill={boxFill}
            stroke={accent}
            strokeWidth="1.4"
          />
          <text
            x="174"
            y="51"
            textAnchor="middle"
            fill={cream}
            fontSize="12"
            fontFamily="monospace"
          >
            R₂
          </text>
          <line x1="238" y1="46" x2="238" y2="146" stroke={accent} strokeWidth="1.5" />
          <circle cx="238" cy="146" r="5" fill={accent} />
          <rect
            x="219"
            y="28"
            width="38"
            height="36"
            rx="4"
            fill={boxFill}
            stroke={accent}
            strokeWidth="1.4"
          />
          <text
            x="238"
            y="51"
            textAnchor="middle"
            fill={cream}
            fontSize="12"
            fontFamily="monospace"
          >
            R₃
          </text>
          <rect
            x="292"
            y="78"
            width="38"
            height="36"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.4"
          />
          <text
            x="311"
            y="101"
            textAnchor="middle"
            fill={cream}
            fontSize="14"
            fontFamily="monospace"
          >
            H
          </text>
          <line x1="370" y1="96" x2="370" y2="146" stroke={accent} strokeWidth="1.5" />
          <circle cx="370" cy="146" r="5" fill={accent} />
          <rect
            x="351"
            y="78"
            width="38"
            height="36"
            rx="4"
            fill={boxFill}
            stroke={accent}
            strokeWidth="1.4"
          />
          <text
            x="370"
            y="101"
            textAnchor="middle"
            fill={cream}
            fontSize="12"
            fontFamily="monospace"
          >
            R₂
          </text>
          <rect
            x="424"
            y="128"
            width="38"
            height="36"
            rx="4"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.4"
          />
          <text
            x="443"
            y="151"
            textAnchor="middle"
            fill={cream}
            fontSize="14"
            fontFamily="monospace"
          >
            H
          </text>
          {/* SWAP */}
          <line x1="518" y1="46" x2="518" y2="146" stroke={cream} strokeWidth="1.6" />
          <text
            x="518"
            y="51"
            textAnchor="middle"
            fill={cream}
            fontSize="14"
            fontFamily="monospace"
          >
            ×
          </text>
          <text
            x="518"
            y="151"
            textAnchor="middle"
            fill={cream}
            fontSize="14"
            fontFamily="monospace"
          >
            ×
          </text>
        </svg>
      );

    case 'vqa-hybrid-loop':
      return (
        <svg viewBox="0 0 640 175" role="img" aria-label={altText} className="h-auto w-full">
          <rect
            x="34"
            y="42"
            width="218"
            height="90"
            rx="6"
            fill={boxFill}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <text
            x="143"
            y="72"
            textAnchor="middle"
            fill={stroke}
            fontSize="11"
            fontFamily="monospace"
          >
            QUANTUM PROCESSOR
          </text>
          <text
            x="143"
            y="96"
            textAnchor="middle"
            fill={cream}
            fontSize="13"
            fontFamily="monospace"
          >
            U(θ)|0…0⟩ → Measure
          </text>
          <text
            x="143"
            y="116"
            textAnchor="middle"
            fill={muted}
            fontSize="10.5"
            fontFamily="sans-serif"
          >
            Prepare &amp; sample shots
          </text>

          <rect
            x="388"
            y="42"
            width="218"
            height="90"
            rx="6"
            fill={boxFill}
            stroke={accent}
            strokeWidth="1.5"
          />
          <text
            x="497"
            y="72"
            textAnchor="middle"
            fill={accent}
            fontSize="11"
            fontFamily="monospace"
          >
            CLASSICAL OPTIMIZER
          </text>
          <text
            x="497"
            y="96"
            textAnchor="middle"
            fill={cream}
            fontSize="13"
            fontFamily="monospace"
          >
            Minimize E(θ) = ⟨Ĥ⟩
          </text>
          <text
            x="497"
            y="116"
            textAnchor="middle"
            fill={muted}
            fontSize="10.5"
            fontFamily="sans-serif"
          >
            Update parameters θ′
          </text>

          {/* Top arrow Q -> C */}
          <line x1="258" y1="68" x2="378" y2="68" stroke={cream} strokeWidth="1.6" />
          <polygon points="378,63 388,68 378,73" fill={cream} />
          <text
            x="320"
            y="56"
            textAnchor="middle"
            fill={muted}
            fontSize="10.5"
            fontFamily="monospace"
          >
            estimated ⟨Ĥ⟩
          </text>

          {/* Bottom arrow C -> Q */}
          <line x1="382" y1="108" x2="262" y2="108" stroke={accent} strokeWidth="1.6" />
          <polygon points="262,103 252,108 262,113" fill={accent} />
          <text
            x="320"
            y="128"
            textAnchor="middle"
            fill={accent}
            fontSize="10.5"
            fontFamily="monospace"
          >
            updated θ′
          </text>
        </svg>
      );

    default:
      return (
        <div className="p-6 text-center font-mono text-xs text-[var(--q-text-tertiary)]">
          Diagram reference: {diagramId}
        </div>
      );
  }
}

export function LessonDiagram({ diagramId, caption, altText }: LessonDiagramProps) {
  return (
    <figure className="my-6 overflow-hidden rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-4 sm:p-5">
      <div className="overflow-x-auto">
        <DiagramSvg diagramId={diagramId} altText={altText} />
      </div>
      <figcaption className="mt-3 border-t border-[var(--q-border-subtle)] pt-3 text-[length:var(--q-text-caption)] leading-relaxed text-[var(--q-text-secondary)]">
        <MathText text={caption} />
      </figcaption>
    </figure>
  );
}
