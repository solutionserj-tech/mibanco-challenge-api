# Demostración del bloqueo intencional

Evidencia del requisito «demostrar que los gates bloquean de verdad». Ningún run de los
que siguen tocó la política ni añadió excepciones: `.security/exceptions.yml` estuvo en
`exceptions: []` de principio a fin.

El secreto es una cadena con forma de clave de AWS generada al azar por
[`scripts/demo-security-gate.sh`](../scripts/demo-security-gate.sh). No es una credencial
real y nunca lo fue.

## Runs

| Paso | Run | Resultado |
| --- | --- | --- |
| 1 y 2 | [50688216168](https://github.com/solutionserj-tech/mibanco-challenge-api/actions/runs/50688216168) (intentos 1 y 2) | rojo |
| 3 | [50690795036](https://github.com/solutionserj-tech/mibanco-challenge-api/actions/runs/50690795036) | rojo |
| 4 | [50691166585](https://github.com/solutionserj-tech/mibanco-challenge-api/actions/runs/50691166585) | verde |

## Qué pasó, en orden

| # | Estado de la rama | Gate | Qué demuestra |
| --- | --- | --- | --- |
| 1 | Un commit introduce `demo/fake-credentials.txt` | **ROJO** | El gate bloquea el secreto. Además destapó un fallo propio: el SARIF del SAST no le llegaba, y el gate lo dijo en vez de darlo por bueno. |
| 2 | Mismo commit, framework ya corregido | **ROJO** | Rojo limpio: los tres controles ejecutados y un único hallazgo bloqueante, el secreto. |
| 3 | Un commit posterior **borra** el fichero | **ROJO** | Borrar el fichero después no limpia el PR. El escaneo lee los commits del rango `base..head`, no el árbol de trabajo. |
| 4 | Historial reescrito: el secreto no existe en ningún commit | **VERDE** | La única salida es que el secreto no esté en la historia. |

El paso 3 es el que más dice. Un `git rm` en un commit siguiente deja el fichero fuera del
árbol de trabajo, pero el secreto sigue en el historial de la rama, que es exactamente
donde un atacante lo leería. El gate no se deja contentar con eso, y hace bien: un secreto
que llegó a un commit es un secreto filtrado, y lo que toca es rotarlo y reescribir la
historia, no borrarlo en el commit siguiente.

## Cómo se comporta el gate

Los escáneres corren con `--exit-code 0` y **no deciden**: solo producen reportes. La
decisión de bloquear la toma un único motor (`security-gate`) aplicando la política. Por eso
en el paso 1 los cuatro jobs de control salieron en verde y el que falló fue el gate.

Un control que no produce reporte se trata como **no ejecutado**, no como aprobado:

```
| Control | Ejecutado | Umbral | Hallazgos | Bloqueantes | Exceptuados |
| sast    | NO        | high   | 0         | 0           | 0           |
...
- Falta el reporte del control obligatorio 'sast'.
  Un control que no se ejecuto no es un control que paso.
```

Ese mensaje es de verdad, del paso 1. Gracias a él se encontró que el artefacto del SAST se
llamaba `sast-sarif` y el gate consolida por patrón `*report*`, así que el SARIF de CodeQL
nunca entraba. Corregido en el framework v1.3.0.
