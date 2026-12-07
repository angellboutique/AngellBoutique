import { Component, AfterViewInit } from '@angular/core';

@Component({
  selector: 'app-root',
  imports: [],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements AfterViewInit {
  ngAfterViewInit() {
    const s = document.createElement('script');
    s.src = 'injected.js';
    document.body.appendChild(s);
  }
}
