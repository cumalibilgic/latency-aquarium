# Session file format

**Save session (JSON)** writes one UTF-8 JSON object. Version 1:

```json
{
  "format": "latency-aquarium/session",
  "version": 1,
  "source": "live",
  "anonymized": true,
  "startedAt": 1767052800000,
  "durationMs": 60000,
  "targets": [
    { "id": "t1", "name": "Target 1", "host": "host-1.invalid", "port": 443, "intervalMs": 5000 }
  ],
  "samples": [
    { "targetId": "t1", "t": 0, "status": "ok", "connectMs": 23.4 },
    { "targetId": "t1", "t": 5000, "status": "timeout", "connectMs": null }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `source` | `live` for measurements, `demo` for simulated data |
| `anonymized` | Whether names, hosts and ids were replaced |
| `startedAt` | Unix time in milliseconds, or `null` for demo data |
| `durationMs` | Length of the session, at most 31 days |
| `targets` | 1 to 64 targets with unique ids |
| `samples` | 1 to 500,000 connection attempts |
| `samples[].t` | Milliseconds from the start of the session to the start of the attempt |
| `samples[].status` | `ok`, `timeout`, `refused`, `dns_error` or `error` |
| `samples[].connectMs` | TCP connect time for `ok`, otherwise `null` |

Anonymizing replaces names, hosts and ids. Ports, intervals and times stay, including the start time.

The app rejects files over 40 MB, unknown versions, references to unknown targets, times outside the
session and two samples of one target at the same moment. Unknown extra fields are ignored.
